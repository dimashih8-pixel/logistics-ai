import type { Offer } from "@prisma/client";
import { prisma } from "./db";
import { distancesTo } from "./geo";
import { ensureCargoCoords } from "./matching";
import { appUrl, esc, notifyUser } from "./telegram";
import { backhaulAllowed } from "./backhaul";

// Плоский тип: у проєкті strict вимкнено, тож розрізнення варіантів за ok не працює
export type OfferResult = {
  ok: boolean;
  offer?: Offer;
  updated?: boolean;
  status?: 403 | 404 | 409;
  error?: string;
};

/**
 * Пропозиція перевізника на вантаж — спільна логіка для сайту і Telegram-кнопки "Взяти".
 * Права перевізника (роль, email) перевіряє той, хто викликає.
 */
export async function createOffer(
  carrierId: string,
  { cargoId, vehicleId, price }: { cargoId: string; vehicleId: string; price: number }
): Promise<OfferResult> {
  const [cargo, vehicle] = await Promise.all([
    prisma.cargo.findUnique({
      where: { id: cargoId },
      select: { status: true, customerId: true, fromCity: true, toCity: true },
    }),
    prisma.vehicle.findUnique({ where: { id: vehicleId } }),
  ]);

  if (!cargo) return { ok: false, status: 404, error: "Вантаж не знайдено" };
  if (cargo.status !== "PUBLISHED") return { ok: false, status: 409, error: "Вантаж вже не приймає пропозиції" };
  if (cargo.customerId === carrierId) return { ok: false, status: 403, error: "Не можна робити пропозицію на свій вантаж" };
  if (!vehicle || vehicle.carrierId !== carrierId) return { ok: false, status: 403, error: "Це не ваша машина" };
  if (vehicle.status !== "ACTIVE") return { ok: false, status: 409, error: "Машина на ремонті" };
  // Машина в рейсі може взяти зворотний вантаж — звідти, куди зараз везе
  if (!vehicle.isAvailable && !(await backhaulAllowed(vehicleId, cargoId))) {
    return { ok: false, status: 409, error: "Машина зайнята іншим рейсом" };
  }

  // Повторна ставка того ж перевізника по тому ж вантажу — оновлюємо ціну, а не плодимо дублі
  const existing = await prisma.offer.findFirst({ where: { cargoId, carrierId, status: "pending" } });

  // Відстань машини до місця завантаження і час прибуття — для порівняння пропозицій
  let distance: { km: number; hours: number | null; isRoad: boolean } | null = null;
  try {
    const c = await ensureCargoCoords(cargoId);
    if (c?.fromLat != null && vehicle.currentLat != null && vehicle.currentLng != null) {
      [distance] = await distancesTo(
        [{ lat: vehicle.currentLat, lng: vehicle.currentLng }],
        { lat: c.fromLat, lng: c.fromLng! }
      );
    }
  } catch (e) {
    console.error("Відстань для пропозиції не пораховано:", e);
  }
  const distData = {
    // Ставка простою фіксується в пропозиції — замовник бачить її до вибору
    waitRatePerHour: vehicle.waitRatePerHour ?? null,
    distanceKm: distance?.km ?? null,
    etaHours: distance?.hours ?? null,
    distanceIsRoad: distance?.isRoad ?? false,
  };

  const offer = existing
    ? await prisma.offer.update({ where: { id: existing.id }, data: { price, vehicleId, ...distData } })
    : await prisma.offer.create({ data: { cargoId, carrierId, vehicleId, price, ...distData } });

  // Замовнику — в Telegram, якщо підключений
  const km = distData.distanceKm != null ? `\n📍 Машина за ≈ ${Math.round(distData.distanceKm)} км від завантаження` : "";
  await notifyUser(
    cargo.customerId,
    `💬 <b>${existing ? "Оновлена пропозиція" : "Нова пропозиція"}</b>\n${esc(cargo.fromCity)} → ${esc(cargo.toCity)}\n💰 <b>${price.toLocaleString("uk-UA")} грн</b>${km}`,
    [[{ text: "Переглянути пропозиції", url: `${appUrl()}/uk/dashboard/my-cargos/${cargoId}` }]],
    "offer"
  ).catch((e) => console.error("Telegram замовнику:", e));

  return { ok: true, offer, updated: Boolean(existing) };
}
