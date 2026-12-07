import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";
import {
  getCurrentUser, unauthorized, forbidden, notFound, conflict, validationError, serverError,
} from "../../../../lib/api";
import { orderStatusSchema } from "../../../../lib/validation";
import { TRANSITIONS, isConfirmedStage } from "../../../../lib/orderStatus";
import { finishedWaitCharge } from "../../../../lib/downtime";
import { straightKm } from "../../../../lib/geo";

/**
 * Наскільки далеко від адреси водій відмітив прибуття — за його свіжою GPS-точкою (не старше 15 хв).
 * null — GPS вимкнено або координат адреси немає. Показується замовнику як підтвердження.
 */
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

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const { id } = await params;
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        cargo: true,
        customer: { select: { name: true, phone: true } },
        carrier: { select: { name: true, phone: true } },
        events: { orderBy: { createdAt: "asc" } },
        reviews: {
          where: { removed: false },
          select: { id: true, authorId: true, targetId: true, rating: true, text: true, disputed: true, createdAt: true },
        },
      },
    });
    // Чуже замовлення — наче його немає (адміністратор бачить для розгляду скарг, лише читання)
    if (!order || (order.customerId !== user.id && order.carrierId !== user.id && user.role !== "ADMIN")) return notFound();

    const vehicle = order.vehicleId
      ? await prisma.vehicle.findUnique({
          where: { id: order.vehicleId },
          select: { type: true, plateNumber: true, capacityKg: true },
        })
      : null;

    // Де машина — лише поки замовлення в роботі (після доставки показ припиняється)
    const ACTIVE = ["CONFIRMED", "ARRIVED_LOADING", "LOADED", "IN_TRANSIT", "ARRIVED_UNLOADING"];
    let tracking: any = null;
    if (ACTIVE.includes(order.status)) {
      const carrier = await prisma.user.findUnique({
        where: { id: order.carrierId },
        select: { gpsEnabled: true, isOnline: true, lastLat: true, lastLng: true, lastAccuracyM: true, locationAt: true, activeVehicleId: true },
      });
      const vehicleLoc = order.vehicleId
        ? await prisma.vehicle.findUnique({ where: { id: order.vehicleId }, select: { currentCity: true } })
        : null;
      if (carrier?.gpsEnabled && carrier.lastLat != null && carrier.locationAt) {
        tracking = {
          on: true,
          lat: carrier.lastLat,
          lng: carrier.lastLng,
          accuracyM: carrier.lastAccuracyM,
          at: carrier.locationAt,
          city: vehicleLoc?.currentCity ?? null,
          // Якщо водій зараз в іншій машині — попереджаємо
          otherVehicle: Boolean(order.vehicleId && carrier.activeVehicleId && carrier.activeVehicleId !== order.vehicleId),
        };
      } else {
        tracking = { on: false, city: vehicleLoc?.currentCity ?? null };
      }
    }

    // Контакти відкриваються лише після підтвердження перевізником
    const open = isConfirmedStage(order.status);
    return NextResponse.json({
      ...order,
      vehicle,
      tracking,
      contactsOpen: open,
      cargo: { ...order.cargo, contactPhone: open ? order.cargo.contactPhone : null },
      customer: { name: order.customer.name, phone: open ? order.customer.phone : null },
      carrier: { name: order.carrier.name, phone: open ? order.carrier.phone : null },
    });
  } catch (error) {
    return serverError("Помилка отримання замовлення:", error);
  }
}

// Перехід на наступний етап (правила — у lib/orderStatus.ts)
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const parsed = orderStatusSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { status, note } = parsed.data;

    const { id } = await params;
    const order = await prisma.order.findUnique({ where: { id } });
    if (!order || (order.customerId !== user.id && order.carrierId !== user.id)) return notFound();

    const rule = TRANSITIONS[status];
    const side = order.carrierId === user.id ? "carrier" : "customer";
    if (rule.by !== "any" && rule.by !== side) return forbidden("Цю дію виконує інша сторона замовлення");
    if (!rule.from.includes(order.status)) return conflict("Неможливо змінити статус з поточного");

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
        where: { id, status: order.status },
        data: { status, completedAt: status === "COMPLETED" ? now : undefined, ...timing, waitCharge },
      });
      if (res.count === 0) return null;

      await tx.orderEvent.create({ data: { orderId: id, status, actorId: user.id, note } });
      // Статус вантажу тримаємо в синхроні із замовленням
      await tx.cargo.update({ where: { id: order.cargoId }, data: { status } });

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
        if (vehicleId) {
          await tx.vehicle.update({ where: { id: vehicleId }, data: { isAvailable: true } });
        }
      }
      return tx.order.findUnique({ where: { id } });
    });

    if (!updated) return conflict("Статус вже змінено, оновіть сторінку");
    return NextResponse.json({ message: "Статус оновлено", order: updated });
  } catch (error) {
    return serverError("Помилка оновлення статусу:", error);
  }
}
