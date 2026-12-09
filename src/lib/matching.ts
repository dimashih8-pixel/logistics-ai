import { prisma } from "./db";
import { cityNameUk, distancesTo, geocode, geocodePlace, straightKm, tidyCity, type Point } from "./geo";
import { telegramNewCargos } from "./telegram";
import { archiveStaleCargos } from "./archive";
import { sendPriceHints } from "./priceHint";

/**
 * AI-диспетчер: шукає машини для вантажу і надсилає перевізникам сповіщення.
 *
 * Динамічний радіус: 20 -> 50 -> 100 -> 200 -> 350 км від місця завантаження.
 *  - Одразу після публікації беремо найменший радіус (не більше INITIAL_MAX_KM), де є хоча б MIN_CANDIDATES машин.
 *    Раніше при малій кількості машин диспетчер одразу стрибав на "всю Україну" — і водій з Києва
 *    отримував вантаж Львів → Ужгород. Тепер далі 100 км — лише поступово, і не далі 350 км.
 *  - Якщо за WIDEN_AFTER_MIN хвилин пропозицій немає — розширюємо на наступний крок
 *    (dispatcherTick, його викликає опитування сповіщень, окремий cron не потрібен).
 * Фільтр: вільна, активна (не на ремонті), кузов підходить, вантажопідйомності вистачає,
 * перевізник онлайн і це не власник вантажу. Одному перевізнику — одне сповіщення на вантаж.
 * Машини без відомого місцезнаходження вантажів не отримують (крім вантажів без координат завантаження).
 */

export const RADIUS_STEPS = [20, 50, 100, 200, 350] as const;
const INITIAL_MAX_KM = 100;
const MIN_CANDIDATES = 3;
const WIDEN_AFTER_MIN = 15;
const NOTIFICATION_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_NOTIFY_PER_STEP = 25;

export const radiusLabel = (r: number | null | undefined) =>
  r == null ? "ще не розпочато" : r === 0 ? "вся Україна" : `${r} км`;

/**
 * Машини, у яких місто вказане, а координат немає (додані до появи диспетчера
 * або геокодер тоді не відповів) — пробуємо знайти координати зараз.
 * Однакові міста запитуються один раз (і далі беруться з кешу).
 */
export async function backfillVehicleCoords(where: { carrierId?: string } = {}, limit = 10) {
  const missing = await prisma.vehicle.findMany({
    where: { ...where, currentLat: null, currentCity: { not: null } },
    select: { id: true, currentCity: true },
    take: limit,
  });
  const byCity = new Map<string, string[]>();
  for (const v of missing) {
    const city = v.currentCity!.trim();
    if (city.length < 2) continue;
    byCity.set(city, [...(byCity.get(city) ?? []), v.id]);
  }
  for (const [city, ids] of byCity) {
    const point = await geocode(city);
    if (!point) continue;
    await prisma.vehicle.updateMany({
      where: { id: { in: ids } },
      data: { currentLat: point.lat, currentLng: point.lng, locationUpdatedAt: new Date() },
    });
  }
}

/**
 * Раніше вантажопідйомність вводили в кг, і багато хто писав тонни ("5" замість 5000) —
 * такі машини не отримували жодного вантажу. Виправляємо їх раз на запуск сервера.
 */
let tonnesFixed = false;
export async function fixTonnesCapacity() {
  if (tonnesFixed) return;
  tonnesFixed = true;
  const r = await prisma.vehicle.updateMany({ where: { capacityKg: { lt: 100 } }, data: { capacityKg: { multiply: 1000 } } });
  if (r.count) console.log(`Виправлено вантажопідйомність (тонни -> кг) у машин: ${r.count}`);
}

/** Знаходить і зберігає координати вантажу (місця завантаження і розвантаження) */
export async function ensureCargoCoords(cargoId: string) {
  const cargo = await prisma.cargo.findUnique({ where: { id: cargoId } });
  if (!cargo) return null;
  if (cargo.fromLat != null && cargo.toLat != null) return cargo;

  const [from, to] = await Promise.all([
    cargo.fromLat != null ? { lat: cargo.fromLat, lng: cargo.fromLng! } : geocodePlace(cargo.fromCity, cargo.fromAddress),
    cargo.toLat != null ? { lat: cargo.toLat, lng: cargo.toLng! } : geocodePlace(cargo.toCity, cargo.toAddress),
  ]);

  return prisma.cargo.update({
    where: { id: cargoId },
    data: {
      fromLat: from?.lat ?? null,
      fromLng: from?.lng ?? null,
      toLat: to?.lat ?? null,
      toLng: to?.lng ?? null,
    },
  });
}

/**
 * Назви міст вантажу — українською і з великої літери ("харьков" -> "Харків").
 * Беремо назву населеного пункту за знайденими координатами; якщо сервіс не знає — лише велика літера.
 */
export async function normalizeCargoCities(cargoId: string) {
  const c = await prisma.cargo.findUnique({
    where: { id: cargoId },
    select: { fromCity: true, toCity: true, fromLat: true, fromLng: true, toLat: true, toLng: true },
  });
  if (!c) return;
  const [from, to] = await Promise.all([
    c.fromLat != null ? cityNameUk({ lat: c.fromLat, lng: c.fromLng! }) : null,
    c.toLat != null ? cityNameUk({ lat: c.toLat, lng: c.toLng! }) : null,
  ]);
  const fromCity = from || tidyCity(c.fromCity);
  const toCity = to || tidyCity(c.toCity);
  if (fromCity !== c.fromCity || toCity !== c.toCity) {
    await prisma.cargo.update({ where: { id: cargoId }, data: { fromCity, toCity } });
  }
}

// Вантажі, створені до появи цієї функції, — виправляємо раз на запуск сервера
let citiesBackfilled = false;
async function backfillCargoCities() {
  if (citiesBackfilled) return;
  citiesBackfilled = true;
  const recent = await prisma.cargo.findMany({
    where: { fromLat: { not: null } },
    select: { id: true },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  for (const c of recent) await normalizeCargoCities(c.id).catch((e) => console.error("normalizeCargoCities:", e));
}

/**
 * Один крок диспетчера для вантажу.
 * widen=false — перший запуск; widen=true — розширити радіус на наступний крок.
 */
export async function dispatchCargo(cargoId: string, { widen = false } = {}) {
  const cargo = await ensureCargoCoords(cargoId);
  if (!cargo || cargo.status !== "PUBLISHED") return { notified: 0, radiusKm: null as number | null };

  await backfillVehicleCoords().catch((e) => console.error("backfillVehicleCoords:", e));
  await fixTonnesCapacity().catch((e) => console.error("fixTonnesCapacity:", e));

  const pickup: Point | null = cargo.fromLat != null && cargo.fromLng != null ? { lat: cargo.fromLat, lng: cargo.fromLng } : null;

  const vehicles = await prisma.vehicle.findMany({
    where: {
      isAvailable: true,
      status: "ACTIVE",
      carrier: { isOnline: true, role: "CARRIER" },
      ...(cargo.bodyType === "OTHER" ? {} : { type: cargo.bodyType }),
      capacityKg: { gte: cargo.weightKg },
      carrierId: { not: cargo.customerId },
    },
    select: { id: true, carrierId: true, capacityKg: true, currentLat: true, currentLng: true },
  });

  // Відстань по прямій — для відбору за радіусом (швидко, без зовнішніх запитів)
  const withDist = vehicles.map((v) => ({
    ...v,
    straight:
      pickup && v.currentLat != null && v.currentLng != null
        ? straightKm({ lat: v.currentLat, lng: v.currentLng }, pickup)
        : null,
  }));

  const inRadius = (r: number) =>
    r === 0 || !pickup ? withDist : withDist.filter((v) => v.straight != null && v.straight <= r);

  // Вибір кроку радіуса
  const currentIdx = cargo.dispatchRadiusKm == null ? -1 : RADIUS_STEPS.indexOf(cargo.dispatchRadiusKm as any);
  let idx = widen ? currentIdx + 1 : Math.max(currentIdx, 0);
  // Без координат місця завантаження радіус не має сенсу — одразу вся Україна
  if (!pickup) idx = RADIUS_STEPS.length - 1;
  if (!widen) {
    // Одразу — не далі 100 км; далі розширюємо лише з часом, якщо ніхто не відгукнувся
    while (RADIUS_STEPS[idx] < INITIAL_MAX_KM && inRadius(RADIUS_STEPS[idx]).length < MIN_CANDIDATES) idx++;
  }
  idx = Math.min(idx, RADIUS_STEPS.length - 1);
  const radiusKm = RADIUS_STEPS[idx];

  // Найближча машина кожного перевізника, кому ще не писали
  const already = new Set(
    (await prisma.cargoNotification.findMany({ where: { cargoId }, select: { carrierId: true } })).map((n) => n.carrierId)
  );
  const bestByCarrier = new Map<string, (typeof withDist)[number]>();
  for (const v of inRadius(radiusKm)) {
    if (already.has(v.carrierId)) continue;
    const prev = bestByCarrier.get(v.carrierId);
    const better =
      !prev ||
      (v.straight ?? Infinity) < (prev.straight ?? Infinity) ||
      ((v.straight ?? Infinity) === (prev.straight ?? Infinity) && v.capacityKg < prev.capacityKg);
    if (better) bestByCarrier.set(v.carrierId, v);
  }
  const picked = [...bestByCarrier.values()]
    .sort((a, b) => (a.straight ?? Infinity) - (b.straight ?? Infinity))
    .slice(0, MAX_NOTIFY_PER_STEP);

  // Дорожні відстані й час прибуття — одним запитом для машин з координатами
  const located = picked.filter((v) => v.currentLat != null && v.currentLng != null);
  const roads = pickup
    ? await distancesTo(located.map((v) => ({ lat: v.currentLat!, lng: v.currentLng! })), pickup)
    : [];
  const roadById = new Map(located.map((v, i) => [v.id, roads[i]]));

  const data = picked.map((v) => {
    const d = roadById.get(v.id);
    return {
      cargoId,
      carrierId: v.carrierId,
      vehicleId: v.id,
      distanceKm: d?.km ?? null,
      etaHours: d?.hours ?? null,
      distanceIsRoad: d?.isRoad ?? false,
      radiusKm,
      // Чим ближче машина і чим менше порожнього місця, тим вищий бал (0..1)
      score:
        0.6 * (d ? Math.max(0, 1 - d.km / 300) : 0.3) +
        0.4 * (cargo.weightKg / v.capacityKg),
      status: "pending",
      expiresAt: new Date(Date.now() + NOTIFICATION_TTL_MS),
    };
  });

  if (data.length) {
    await prisma.cargoNotification.createMany({ data });
    await telegramNewCargos(data);
  }
  await prisma.cargo.update({ where: { id: cargoId }, data: { dispatchRadiusKm: radiusKm, dispatchedAt: new Date() } });

  return { notified: data.length, radiusKm };
}

/** Сумісність зі старим викликом */
export async function notifyMatchingCarriers(cargo: { id: string }) {
  const r = await dispatchCargo(cargo.id);
  return r.notified;
}

let lastTick = 0;

/**
 * Розширення радіуса для вантажів без пропозицій. Викликається з опитування сповіщень
 * (не частіше разу на хвилину на один сервер) — так не потрібен окремий планувальник.
 */
export async function dispatcherTick() {
  if (Date.now() - lastTick < 60_000) return;
  lastTick = Date.now();
  await archiveStaleCargos().catch((e) => console.error("archiveStaleCargos:", e));
  await backfillCargoCities().catch((e) => console.error("backfillCargoCities:", e));
  await sendPriceHints().catch((e) => console.error("sendPriceHints:", e));

  const cutoff = new Date(Date.now() - WIDEN_AFTER_MIN * 60_000);
  const stale = await prisma.cargo.findMany({
    where: {
      status: "PUBLISHED",
      dispatchedAt: { lt: cutoff },
      dispatchRadiusKm: { notIn: [0, RADIUS_STEPS[RADIUS_STEPS.length - 1]] },
      offers: { none: {} },
    },
    select: { id: true },
    orderBy: { dispatchedAt: "asc" },
    take: 5,
  });

  // Вантажі, створені до появи диспетчера (ні разу не розсилались)
  const never = await prisma.cargo.findMany({
    where: { status: "PUBLISHED", dispatchedAt: null },
    select: { id: true },
    orderBy: { createdAt: "desc" },
    take: 5,
  });
  for (const c of never) {
    try {
      await dispatchCargo(c.id);
    } catch (e) {
      console.error("Диспетчер: не вдалося розіслати старий вантаж", c.id, e);
    }
  }

  for (const c of stale) {
    try {
      await dispatchCargo(c.id, { widen: true });
    } catch (e) {
      console.error("Диспетчер: не вдалося розширити пошук", c.id, e);
    }
  }
}

const CARRIER_DEFAULT_RADIUS_KM = 100;
const CARRIER_MAX_NEW = 20;

/**
 * Пошук з боку перевізника ("шукаю вантажі автоматично"): коли перевізник виходить онлайн,
 * оновлює місцезнаходження машини або додає машину — шукаємо для нього вантажі, що вже є на біржі.
 * Раніше вантаж розсилався лише в момент публікації, і перевізник, що з'явився пізніше,
 * про нього не дізнавався.
 *
 * Радіус — той, у якому зараз шукає сам вантаж (0 = вся Україна); якщо диспетчер для вантажу
 * ще не запускався — 100 км. Відстань тут по прямій (позначається як така), щоб не витрачати
 * ліміт дорожніх запитів на кожне оновлення GPS.
 */
export async function findCargosForCarrier(carrierId: string) {
  const carrier = await prisma.user.findUnique({ where: { id: carrierId }, select: { isOnline: true, role: true } });
  if (!carrier?.isOnline || carrier.role !== "CARRIER") return 0;
  await fixTonnesCapacity().catch((e) => console.error("fixTonnesCapacity:", e));

  const vehicles = await prisma.vehicle.findMany({
    where: { carrierId, isAvailable: true, status: "ACTIVE" },
    select: { id: true, type: true, capacityKg: true, currentLat: true, currentLng: true },
  });
  if (vehicles.length === 0) return 0;

  const notified = await prisma.cargoNotification.findMany({ where: { carrierId }, select: { cargoId: true } });
  const cargos = await prisma.cargo.findMany({
    where: {
      status: "PUBLISHED",
      customerId: { not: carrierId },
      id: { notIn: notified.map((n) => n.cargoId) },
      createdAt: { gt: new Date(Date.now() - 30 * 24 * 3600_000) },
    },
    select: {
      id: true, bodyType: true, weightKg: true, fromLat: true, fromLng: true, dispatchRadiusKm: true,
    },
    orderBy: { createdAt: "desc" },
    take: 300,
  });

  const matches: { cargoId: string; vehicleId: string; km: number | null; radius: number; spare: number }[] = [];
  for (const c of cargos) {
    // 0 ("вся Україна") лишився у старих вантажах — тепер це максимум 350 км
    const MAX_R = RADIUS_STEPS[RADIUS_STEPS.length - 1];
    const radius = c.dispatchRadiusKm === 0 ? MAX_R : c.dispatchRadiusKm ?? CARRIER_DEFAULT_RADIUS_KM;
    const pickup = c.fromLat != null && c.fromLng != null ? { lat: c.fromLat, lng: c.fromLng } : null;
    let best: (typeof matches)[number] | null = null;

    for (const v of vehicles) {
      if (c.bodyType !== "OTHER" && v.type !== c.bodyType) continue;
      if (v.capacityKg < c.weightKg) continue;
      const km =
        pickup && v.currentLat != null && v.currentLng != null
          ? Math.round(straightKm({ lat: v.currentLat, lng: v.currentLng }, pickup))
          : null;
      // Машина без координат — лише для вантажів без координат завантаження
      const fits = km == null ? !pickup : km <= radius;
      if (!fits) continue;
      const cand = { cargoId: c.id, vehicleId: v.id, km, radius, spare: v.capacityKg - c.weightKg };
      if (!best || (km ?? Infinity) < (best.km ?? Infinity) || ((km ?? Infinity) === (best.km ?? Infinity) && cand.spare < best.spare)) {
        best = cand;
      }
    }
    if (best) matches.push(best);
  }

  const picked = matches.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity)).slice(0, CARRIER_MAX_NEW);
  if (picked.length) {
    await prisma.cargoNotification.createMany({
      data: picked.map((m) => ({
        cargoId: m.cargoId,
        carrierId,
        vehicleId: m.vehicleId,
        distanceKm: m.km,
        distanceIsRoad: false,
        radiusKm: m.radius,
        score: m.km != null ? Math.max(0, 1 - m.km / 300) : 0.3,
        status: "pending",
        expiresAt: new Date(Date.now() + NOTIFICATION_TTL_MS),
      })),
    });
    await telegramNewCargos(picked.map((m) => ({ cargoId: m.cargoId, carrierId, vehicleId: m.vehicleId, distanceKm: m.km })));
  }
  return picked.length;
}

/** Не частіше разу на 2 хвилини на перевізника (GPS шле точку щохвилини) */
const lastCarrierSearch = new Map<string, number>();
export async function findCargosForCarrierThrottled(carrierId: string) {
  const last = lastCarrierSearch.get(carrierId) ?? 0;
  if (Date.now() - last < 120_000) return 0;
  lastCarrierSearch.set(carrierId, Date.now());
  return findCargosForCarrier(carrierId);
}
