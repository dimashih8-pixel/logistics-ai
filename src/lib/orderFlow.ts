// Етапи замовлення — спільна логіка для сайту і Telegram-кнопок.
import { prisma } from "./db";
import { TRANSITIONS } from "./orderStatus";
import { finishedWaitCharge } from "./downtime";
import { straightKm } from "./geo";
import { backhaulAllowed } from "./backhaul";

export type FlowResult = { ok: boolean; status?: 403 | 404 | 409; error?: string; message?: string; order?: any; backhaul?: boolean };
const fail = (status: 403 | 404 | 409, error: string): FlowResult => ({ ok: false, status, error });

const ACTIVE = ["CARRIER_SELECTED", "CONFIRMED", "ARRIVED_LOADING", "LOADED", "IN_TRANSIT", "ARRIVED_UNLOADING"];

/** Наскільки далеко від адреси водій відмітив прибуття — за свіжою GPS-точкою (до 15 хв) */
async function arrivalDistanceKm(carrierId: string, place: { lat: number | null; lng: number | null }) {
  if (place.lat == null || place.lng == null) return null;
  const c = await prisma.user.findUnique({
    where: { id: carrierId },
    select: { gpsEnabled: true, lastLat: true, lastLng: true, locationAt: true },
  });
  if (!c?.gpsEnabled || c.lastLat == null || c.lastLng == null || !c.locationAt) return null;
  if (Date.now() - c.locationAt.getTime() > 15 * 60_000) return null;
  return Math.round(straightKm({ lat: c.lastLat, lng: c.lastLng }, { lat: place.lat, lng: place.lng }) * 10) / 10;
}

/** Машину звільняємо, лише якщо вона не потрібна в іншому активному замовленні */
export async function freeVehicle(tx: any, vehicleId: string, exceptOrderId: string) {
  const other = await tx.order.findFirst({
    where: { vehicleId, id: { not: exceptOrderId }, status: { in: ACTIVE as any } },
    select: { id: true },
  });
  if (!other) await tx.vehicle.update({ where: { id: vehicleId }, data: { isAvailable: true } });
}

/** Перехід на наступний етап (правила — у lib/orderStatus.ts) */
export async function changeOrderStatus(userId: string, orderId: string, status: string, note?: string | null): Promise<FlowResult> {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order || (order.customerId !== userId && order.carrierId !== userId)) return fail(404, "Замовлення не знайдено");

  const rule = TRANSITIONS[status];
  if (!rule) return fail(409, "Невідомий етап");
  const side = order.carrierId === userId ? "carrier" : "customer";
  if (rule.by !== "any" && rule.by !== side) return fail(403, "Цю дію виконує інша сторона замовлення");
  if (!rule.from.includes(order.status)) return fail(409, "Неможливо змінити статус з поточного");

  // Таймер простою: фіксуємо час прибуття і завершення завантаження/розвантаження
  const now = new Date();
  const timing: Record<string, Date | number | null> = {};
  if (status === "ARRIVED_LOADING" || status === "ARRIVED_UNLOADING") {
    const cargo = await prisma.cargo.findUnique({
      where: { id: order.cargoId },
      select: { fromLat: true, fromLng: true, toLat: true, toLng: true },
    });
    if (status === "ARRIVED_LOADING") {
      timing.loadingArrivedAt = now;
      timing.loadingArrivalKm = await arrivalDistanceKm(order.carrierId, { lat: cargo?.fromLat ?? null, lng: cargo?.fromLng ?? null });
    } else {
      timing.unloadingArrivedAt = now;
      timing.unloadingArrivalKm = await arrivalDistanceKm(order.carrierId, { lat: cargo?.toLat ?? null, lng: cargo?.toLng ?? null });
    }
  }
  if (status === "LOADED" && order.loadingArrivedAt && !order.loadingDoneAt) timing.loadingDoneAt = now;
  // Замовник підтвердив отримання — розвантаження точно закінчено, якщо водій не відмітив раніше
  if (status === "DELIVERED" && order.unloadingArrivedAt && !order.unloadingDoneAt) timing.unloadingDoneAt = now;
  const waitCharge = finishedWaitCharge({ ...order, ...(timing as any) });

  const updated = await prisma.$transaction(async (tx) => {
    // Умова по старому статусу — щоб два однакові кліки не провели перехід двічі
    const res = await tx.order.updateMany({
      where: { id: orderId, status: order.status },
      data: { status: status as any, completedAt: status === "COMPLETED" ? now : undefined, ...timing, waitCharge },
    });
    if (res.count === 0) return null;

    await tx.orderEvent.create({ data: { orderId, status: status as any, actorId: userId, note: note ?? null } });
    // Статус вантажу тримаємо в синхроні із замовленням
    await tx.cargo.update({ where: { id: order.cargoId }, data: { status: status as any } });

    // Машина звільняється, коли замовник підтвердив отримання
    if (status === "DELIVERED") {
      let vehicleId = order.vehicleId;
      if (!vehicleId) {
        // Старі замовлення, створені до появи поля vehicleId
        const accepted = await tx.offer.findFirst({
          where: { cargoId: order.cargoId, status: "accepted" },
          select: { vehicleId: true },
        });
        vehicleId = accepted?.vehicleId ?? null;
      }
      if (vehicleId) await freeVehicle(tx, vehicleId, orderId);
    }
    return tx.order.findUnique({ where: { id: orderId } });
  });

  if (!updated) return fail(409, "Статус вже змінено, оновіть сторінку");
  // Отримання підтверджено, а водій «Розвантажено» не відмічав — зворотний вантаж ще не пропонували
  return { ok: true, message: "Статус оновлено", order: updated, backhaul: status === "DELIVERED" && !order.unloadingDoneAt };
}

/**
 * Водій відмічає «Розвантажено»: зупиняє таймер простою, машина вже порожня —
 * звільняємо її і переносимо в місто розвантаження (щоб одразу шукати зворотний вантаж).
 * Статус не змінюється: отримання все одно підтверджує замовник.
 */
export async function markUnloaded(userId: string, orderId: string): Promise<FlowResult> {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order || (order.customerId !== userId && order.carrierId !== userId)) return fail(404, "Замовлення не знайдено");
  if (order.carrierId !== userId) return fail(403, "Відмічає водій");
  if (order.status !== "ARRIVED_UNLOADING" || !order.unloadingArrivedAt) return fail(409, "Спершу відмітьте прибуття на розвантаження");
  if (order.unloadingDoneAt) return fail(409, "Розвантаження вже відмічено");

  const now = new Date();
  const waitCharge = finishedWaitCharge({ ...order, unloadingDoneAt: now });
  const cargo = await prisma.cargo.findUnique({ where: { id: order.cargoId }, select: { toCity: true, toLat: true, toLng: true } });

  await prisma.$transaction(async (tx) => {
    await tx.order.update({ where: { id: orderId }, data: { unloadingDoneAt: now, waitCharge } });
    await tx.orderEvent.create({
      data: { orderId, status: "ARRIVED_UNLOADING", actorId: userId, note: "Розвантажено — таймер простою зупинено" },
    });
    if (order.vehicleId) {
      await tx.vehicle.update({
        where: { id: order.vehicleId },
        data: {
          ...(cargo?.toLat != null ? { currentLat: cargo.toLat, currentLng: cargo.toLng, currentCity: cargo.toCity, locationUpdatedAt: now } : {}),
        },
      });
      await freeVehicle(tx, order.vehicleId, orderId);
    }
  });
  return { ok: true, message: "Розвантаження відмічено" };
}

/**
 * Відповідь на вибір перевізника.
 * - Перевізник: accept=true -> замовлення підтверджене; accept=false -> відмова.
 * - Замовник: accept=false -> скасувати свій вибір, поки перевізник не відповів.
 */
class RespondConflict extends Error {}
export async function respondOrder(userId: string, orderId: string, accept: boolean, note?: string | null): Promise<FlowResult> {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order || (order.customerId !== userId && order.carrierId !== userId)) return fail(404, "Замовлення не знайдено");
  if (order.status !== "CARRIER_SELECTED") return fail(409, "Замовлення вже не очікує відповіді");

  const isCarrier = order.carrierId === userId;
  if (accept && !isCarrier) return fail(409, "Підтвердити може лише перевізник");

  try {
    if (accept) {
      const backhaulOk = order.vehicleId ? await backhaulAllowed(order.vehicleId, order.cargoId) : false;
      await prisma.$transaction(async (tx) => {
        const res = await tx.order.updateMany({ where: { id: orderId, status: "CARRIER_SELECTED" }, data: { status: "CONFIRMED" } });
        if (res.count === 0) throw new RespondConflict("Замовлення вже змінено");

        if (order.vehicleId) {
          const busy = await tx.vehicle.updateMany({ where: { id: order.vehicleId, isAvailable: true }, data: { isAvailable: false } });
          // Зайнята машина може підтвердити зворотний вантаж — звідти, куди везе зараз
          if (busy.count === 0 && !backhaulOk) throw new RespondConflict("Ця машина вже зайнята іншим замовленням. Відмовтеся або звільніть машину.");
        }

        await tx.cargo.update({ where: { id: order.cargoId }, data: { status: "CONFIRMED" } });
        if (order.offerId) await tx.offer.update({ where: { id: order.offerId }, data: { status: "accepted" } });
        await tx.offer.updateMany({ where: { cargoId: order.cargoId, status: "pending" }, data: { status: "rejected" } });
        // AI-диспетчер більше не розсилає цей вантаж
        await tx.cargoNotification.updateMany({ where: { cargoId: order.cargoId, status: "pending" }, data: { status: "expired" } });
        await tx.orderEvent.create({
          data: { orderId, status: "CONFIRMED", actorId: userId, note: note ?? "Перевізник підтвердив замовлення" },
        });
      });
      return { ok: true, message: "Замовлення підтверджено" };
    }

    // Відмова перевізника або скасування вибору замовником
    await prisma.$transaction(async (tx) => {
      const res = await tx.order.deleteMany({ where: { id: orderId, status: "CARRIER_SELECTED" } });
      if (res.count === 0) throw new RespondConflict("Замовлення вже змінено");
      if (order.offerId) {
        await tx.offer.update({
          where: { id: order.offerId },
          // Відмова перевізника -> declined; скасування замовником -> пропозиція знову pending
          data: { status: isCarrier ? "declined" : "pending" },
        });
      }
      await tx.cargo.update({ where: { id: order.cargoId }, data: { status: "PUBLISHED" } });
    });
    return { ok: true, message: isCarrier ? "Ви відмовилися від замовлення" : "Вибір перевізника скасовано" };
  } catch (e) {
    if (e instanceof RespondConflict) return fail(409, e.message);
    throw e;
  }
}
