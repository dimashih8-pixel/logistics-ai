import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";
import {
  getCurrentUser, unauthorized, forbidden, notFound, conflict, validationError, serverError,
} from "../../../../lib/api";
import { orderStatusSchema } from "../../../../lib/validation";
import { isConfirmedStage } from "../../../../lib/orderStatus";
import { changeOrderStatus } from "../../../../lib/orderFlow";
import { notifyOrderEvent } from "../../../../lib/orderTelegram";
import { suggestBackhaul } from "../../../../lib/driverSearch";
import { riskSet } from "../../../../lib/cargoRisk";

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
    const riskZone = (await riskSet([order.cargoId])).has(order.cargoId);
    return NextResponse.json({
      ...order,
      vehicle,
      tracking,
      contactsOpen: open,
      cargo: { ...order.cargo, riskZone, contactPhone: open ? order.cargo.contactPhone : null },
      customer: { name: order.customer.name, phone: open ? order.customer.phone : null },
      carrier: { name: order.carrier.name, phone: open ? order.carrier.phone : null },
    });
  } catch (error) {
    return serverError("Помилка отримання замовлення:", error);
  }
}

// Перехід на наступний етап (правила — у lib/orderStatus.ts, логіка — у lib/orderFlow.ts)
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const parsed = orderStatusSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { status, note } = parsed.data;
    const { id } = await params;

    const r = await changeOrderStatus(user.id, id, status, note);
    if (!r.ok) return r.status === 404 ? notFound() : r.status === 403 ? forbidden(r.error) : conflict(r.error!);

    // Іншій стороні — в Telegram, з кнопкою наступного кроку
    await notifyOrderEvent(id, status, user.id);
    if (r.backhaul) await suggestBackhaul(id);
    return NextResponse.json({ message: r.message, order: r.order });
  } catch (error) {
    return serverError("Помилка оновлення статусу:", error);
  }
}
