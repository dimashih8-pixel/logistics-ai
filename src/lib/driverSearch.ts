// ШІ для водія: "я в Полтаві, тент 20 т, вільний завтра" -> підходящі вантажі в Telegram
import { prisma } from "./db";
import type { DriverRequest } from "./ai";
import { geocode, straightKm, type Point } from "./geo";
import { bodyTypeLabel } from "./labels";
import { telegramNewCargos, sendMessage, esc } from "./telegram";
import { arrivalDay } from "./backhaul";

const RADII = [50, 150, 300]; // км від водія до місця завантаження, розширюємо поступово
const DEST_KM = 120;          // "в бік Києва" = розвантаження не далі 120 км від Києва
const MAX_RESULTS = 5;

const tons = (kg: number) => `${(kg / 1000).toLocaleString("uk-UA", { maximumFractionDigits: 2 })} т`;

export async function driverSearch(carrierId: string, chatId: string, req: DriverRequest) {
  // 1. Де водій
  const vehicles = await prisma.vehicle.findMany({
    where: { carrierId, status: "ACTIVE" },
    orderBy: { createdAt: "desc" },
  });

  let here: Point | null = null;
  if (req.city) {
    here = await geocode(req.city);
    if (!here) {
      await sendMessage(chatId, `🤔 Не знайшов на карті «${esc(req.city)}». Напишіть місто інакше, наприклад: <i>я в Полтаві, тент 20 т</i>`);
      return;
    }
  }

  // 2. Яка машина: та, що підходить під опис; якщо такої немає — створюємо
  const fits = (v: (typeof vehicles)[number]) =>
    (!req.bodyType || v.type === req.bodyType) && (!req.capacityKg || Math.abs(v.capacityKg - req.capacityKg) <= 1000);
  let vehicle =
    vehicles.find((v) => v.isAvailable && fits(v)) ||
    (!req.bodyType && !req.capacityKg ? vehicles.find((v) => v.isAvailable) : undefined);

  let created = false;
  if (!vehicle) {
    if (!req.bodyType || !req.capacityKg) {
      const busy = vehicles.length > 0 && vehicles.every((v) => !v.isAvailable);
      await sendMessage(
        chatId,
        busy
          ? "🚚 Усі ваші машини зараз у рейсах. Напишіть, яка машина звільнилась, наприклад: <i>тент 20 т вільний у Полтаві</i>"
          : "🚚 Уточніть машину: тип кузова і скільки тонн. Наприклад: <i>я в Полтаві, тент 20 т, вільний завтра</i>"
      );
      return;
    }
    vehicle = await prisma.vehicle.create({
      data: {
        carrierId,
        type: req.bodyType as any,
        capacityKg: req.capacityKg,
        currentCity: req.city ?? null,
        currentLat: here?.lat ?? null,
        currentLng: here?.lng ?? null,
        locationUpdatedAt: here ? new Date() : null,
        notes: "Додано через Telegram-бота",
      },
    });
    created = true;
  } else if (here) {
    // Водій сказав, де він, — переносимо туди машину
    vehicle = await prisma.vehicle.update({
      where: { id: vehicle.id },
      data: { currentCity: req.city, currentLat: here.lat, currentLng: here.lng, locationUpdatedAt: new Date() },
    });
  }

  const from: Point | null =
    here ?? (vehicle.currentLat != null && vehicle.currentLng != null ? { lat: vehicle.currentLat, lng: vehicle.currentLng } : null);
  if (!from) {
    await sendMessage(chatId, "📍 Напишіть, в якому ви місті, наприклад: <i>я в Полтаві</i>");
    return;
  }

  // Водій шукає роботу — значить, він на лінії
  await prisma.user.update({ where: { id: carrierId }, data: { isOnline: true } });

  // 3. Куди хоче
  let dest: Point | null = null;
  if (req.toCity) dest = await geocode(req.toCity);

  // 4. Пошук
  const { found, radius } = await findCargosNear({ carrierId, vehicle, from, date: req.date, dest, minPrice: req.minPrice });

  // 5. Відповідь
  const summary = [
    created ? `➕ Додав вашу машину: ${esc(bodyTypeLabel(vehicle.type))}, ${tons(vehicle.capacityKg)}.` : `🚚 ${esc(bodyTypeLabel(vehicle.type))}, ${tons(vehicle.capacityKg)}`,
    `📍 ${esc(req.city || vehicle.currentCity || "ваше місце")}${req.toCity ? ` → ${esc(req.toCity)}` : ""}${req.date ? ` · з ${new Date(req.date).toLocaleDateString("uk-UA", { day: "2-digit", month: "2-digit" })}` : ""}`,
    req.toCity && !dest ? `⚠️ Не знайшов на карті «${esc(req.toCity)}» — шукаю в усіх напрямках.` : "",
  ].filter(Boolean).join("\n");

  if (found.length === 0) {
    await sendMessage(
      chatId,
      `${summary}\n\n😕 Зараз підходящих вантажів у радіусі ${RADII[RADII.length - 1]} км немає.\n🟢 Ви на лінії — щойно з'явиться вантаж поруч, одразу надішлю сюди.`
    );
    return;
  }

  await sendMessage(chatId, `${summary}\n\n🔎 Знайшов вантажів: ${found.length} (до ${radius} км від вас). Тисніть «Взяти» під потрібним:`);

  await deliverCargos(carrierId, vehicle.id, found, radius);
}

type Vehicle = { id: string; type: string; capacityKg: number };
type Found = { id: string; km: number }[];

/** Вантажі поруч із точкою під машину: радіус 50 → 150 → 300 км, до 5 штук */
export async function findCargosNear(opts: {
  carrierId: string;
  vehicle: Vehicle;
  from: Point;
  date?: string;
  dest?: Point | null;
  minPrice?: number;
}): Promise<{ found: (Found[number] & { priceOffered: number | null })[]; radius: number }> {
  const { carrierId, vehicle, from, date, dest, minPrice } = opts;
  // Дати: від дня, коли вільний (або сьогодні), ± 1 день
  const day = date ? new Date(`${date}T00:00:00+02:00`) : new Date(new Date().toDateString());
  const dateFrom = new Date(day.getTime() - 24 * 3600_000);
  const dateTo = new Date(day.getTime() + 2 * 24 * 3600_000);

  const cargos = await prisma.cargo.findMany({
    where: {
      status: "PUBLISHED",
      customerId: { not: carrierId },
      weightKg: { lte: vehicle.capacityKg },
      ...(vehicle.type === "OTHER" ? {} : { bodyType: { in: [vehicle.type, "OTHER"] as any } }),
      loadingDate: date ? { gte: dateFrom, lt: dateTo } : { gte: dateFrom },
      fromLat: { not: null },
      ...(minPrice ? { priceOffered: { gte: minPrice } } : {}),
    },
    select: { id: true, fromLat: true, fromLng: true, toLat: true, toLng: true, priceOffered: true, distanceKm: true },
    take: 500,
  });

  const scored = cargos
    .map((c) => ({ ...c, km: straightKm(from, { lat: c.fromLat!, lng: c.fromLng! }) }))
    .filter((c) => !dest || (c.toLat != null && straightKm(dest, { lat: c.toLat, lng: c.toLng! }) <= DEST_KM));

  let found: typeof scored = [];
  let radius = RADII[0];
  for (const r of RADII) {
    radius = r;
    found = scored.filter((c) => c.km <= r);
    if (found.length >= 3) break;
  }
  // Ближчі вище; при рівній відстані (±10 км) — дорожчі за км
  const perKm = (c: (typeof found)[number]) => (c.priceOffered && c.distanceKm ? c.priceOffered / c.distanceKm : 0);
  found.sort((a, b) => (Math.abs(a.km - b.km) > 10 ? a.km - b.km : perKm(b) - perKm(a)));
  return { found: found.slice(0, MAX_RESULTS), radius };
}

/** Записуємо як сповіщення (видно і на сайті, диспетчер не надішле вдруге) і шлемо в Telegram з кнопкою «Взяти» */
async function deliverCargos(carrierId: string, vehicleId: string, found: Found, radius: number) {
  const already = new Set(
    (await prisma.cargoNotification.findMany({
      where: { carrierId, cargoId: { in: found.map((c) => c.id) } },
      select: { cargoId: true },
    })).map((n) => n.cargoId)
  );
  const fresh = found.filter((c) => !already.has(c.id));
  if (fresh.length) {
    await prisma.cargoNotification.createMany({
      data: fresh.map((c) => ({
        cargoId: c.id,
        carrierId,
        vehicleId,
        distanceKm: Math.round(c.km),
        distanceIsRoad: false,
        radiusKm: radius,
        score: Math.max(0, 1 - c.km / 300),
        status: "pending",
        expiresAt: new Date(Date.now() + 24 * 3600_000),
      })),
    });
  }
  await telegramNewCargos(found.map((c) => ({ cargoId: c.id, carrierId, vehicleId, distanceKm: c.km })));
}

/**
 * Зворотне завантаження — вантажі звідти, куди водій везе, щоб не їхати порожнім.
 * stage "early" — одразу після підтвердження рейсу (на дату орієнтовного прибуття);
 * "late" — після розвантаження: лише нові вантажі, які ще не надсилали.
 * Нічого не шле, якщо Telegram не підключено.
 */
export async function suggestBackhaul(orderId: string, stage: "early" | "late" = "late") {
  try {
    const o = await prisma.order.findUnique({
      where: { id: orderId },
      select: {
        carrierId: true, vehicleId: true,
        cargo: { select: { id: true, toCity: true, toLat: true, toLng: true, loadingDate: true, routeHours: true, distanceKm: true } },
      },
    });
    if (!o?.vehicleId || o.cargo.toLat == null) return;
    const link = await prisma.telegramLink.findUnique({ where: { userId: o.carrierId } });
    if (!link) return;
    const vehicle = await prisma.vehicle.findUnique({ where: { id: o.vehicleId }, select: { id: true, type: true, capacityKg: true } });
    if (!vehicle) return;

    const { found: all, radius } = await findCargosNear({
      carrierId: o.carrierId,
      vehicle,
      from: { lat: o.cargo.toLat, lng: o.cargo.toLng! },
      // early — навколо дня прибуття; late — сьогодні ± 1 і завтра
      date: stage === "early" ? arrivalDay(o.cargo) : new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Kyiv" }),
    });
    // Під час рейсу брати можна лише вантажі до 150 км від розвантаження (правило — lib/backhaul.ts)
    const candidates = all.filter((c) => c.id !== o.cargo.id && (stage !== "early" || c.km <= 150));

    if (stage === "early") {
      if (!candidates.length) {
        await sendMessage(
          link.chatId,
          `🔁 <b>Вантаж на зворотний шлях</b>\nБіля ${esc(o.cargo.toCity)} поки нічого підходящого немає. Перевірю ще раз, коли розвантажитесь.`
        );
        return;
      }
      await sendMessage(
        link.chatId,
        `🔁 <b>Вантаж на зворотний шлях</b>\nВи їдете в ${esc(o.cargo.toCity)} — ось що вже є звідти (до ${radius} км), щоб не повертатися порожнім.\nМожна брати вже зараз:`
      );
      await deliverCargos(o.carrierId, vehicle.id, candidates, radius);
      return;
    }

    // Після розвантаження — лише нові, щоб не дублювати те, що надсилали після підтвердження
    const sent = new Set(
      (await prisma.cargoNotification.findMany({
        where: { carrierId: o.carrierId, cargoId: { in: candidates.map((c) => c.id) } },
        select: { cargoId: true },
      })).map((n) => n.cargoId)
    );
    const found = candidates.filter((c) => !sent.has(c.id));
    if (!found.length && candidates.length) {
      await sendMessage(
        link.chatId,
        `🔁 <b>Зворотне завантаження</b>\nНових вантажів біля ${esc(o.cargo.toCity)} немає — ті, що я надсилав раніше, ще актуальні, дивіться вище.\nВи онлайн — щойно з'явиться новий, надішлю.`
      );
      return;
    }
    if (!found.length) {
      await sendMessage(
        link.chatId,
        `🔁 <b>Зворотне завантаження</b>
Біля ${esc(o.cargo.toCity)} зараз підходящих вантажів немає. Ви онлайн — щойно з'явиться, надішлю.
Або напишіть, куди хочете їхати далі, наприклад: <i>вільний завтра, в бік Києва</i>`
      );
      return;
    }
    await sendMessage(link.chatId, `🔁 <b>Зворотне завантаження</b>
Вантажі біля ${esc(o.cargo.toCity)} (до ${radius} км) — щоб не їхати порожнім:`);
    await deliverCargos(o.carrierId, vehicle.id, found, radius);
  } catch (e) {
    console.error("Зворотне завантаження:", e);
  }
}

