import { prisma } from "./db";
import { distancesTo, geocode, geocodePlace, straightKm, type Point } from "./geo";

/**
 * AI-диспетчер: шукає машини для вантажу і надсилає перевізникам сповіщення.
 *
 * Динамічний радіус: 20 км -> 50 км -> 100 км -> вся Україна (0).
 *  - Одразу після публікації беремо найменший радіус, де є хоча б MIN_CANDIDATES машин.
 *  - Якщо за WIDEN_AFTER_MIN хвилин пропозицій немає — розширюємо на наступний крок
 *    (dispatcherTick, його викликає опитування сповіщень, окремий cron не потрібен).
 * Фільтр: вільна, активна (не на ремонті), кузов підходить, вантажопідйомності вистачає,
 * перевізник онлайн і це не власник вантажу. Одному перевізнику — одне сповіщення на вантаж.
 * Машини без відомого місцезнаходження потрапляють лише на кроці "вся Україна".
 */

export const RADIUS_STEPS = [20, 50, 100, 0] as const;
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
 * Один крок диспетчера для вантажу.
 * widen=false — перший запуск; widen=true — розширити радіус на наступний крок.
 */
export async function dispatchCargo(cargoId: string, { widen = false } = {}) {
  const cargo = await ensureCargoCoords(cargoId);
  if (!cargo || cargo.status !== "PUBLISHED") return { notified: 0, radiusKm: null as number | null };

  await backfillVehicleCoords().catch((e) => console.error("backfillVehicleCoords:", e));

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
    while (idx < RADIUS_STEPS.length - 1 && inRadius(RADIUS_STEPS[idx]).length < MIN_CANDIDATES) idx++;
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

  if (data.length) await prisma.cargoNotification.createMany({ data });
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

  const cutoff = new Date(Date.now() - WIDEN_AFTER_MIN * 60_000);
  const stale = await prisma.cargo.findMany({
    where: {
      status: "PUBLISHED",
      dispatchedAt: { lt: cutoff },
      dispatchRadiusKm: { not: 0 },
      offers: { none: {} },
    },
    select: { id: true },
    orderBy: { dispatchedAt: "asc" },
    take: 5,
  });

  for (const c of stale) {
    try {
      await dispatchCargo(c.id, { widen: true });
    } catch (e) {
      console.error("Диспетчер: не вдалося розширити пошук", c.id, e);
    }
  }
}
