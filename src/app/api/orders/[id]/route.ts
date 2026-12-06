import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";
import {
  getCurrentUser, unauthorized, forbidden, notFound, conflict, validationError, serverError,
} from "../../../../lib/api";
import { orderStatusSchema } from "../../../../lib/validation";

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
      },
    });
    // Чужой заказ — как будто его нет
    if (!order || (order.customerId !== user.id && order.carrierId !== user.id)) return notFound();

    return NextResponse.json(order);
  } catch (error) {
    return serverError("Помилка отримання замовлення:", error);
  }
}

// Кто и из какого статуса может перевести заказ
const TRANSITIONS = {
  IN_TRANSIT: { from: "CONFIRMED", by: "carrier" },
  DELIVERED: { from: "IN_TRANSIT", by: "carrier" },
  COMPLETED: { from: "DELIVERED", by: "customer" },
} as const;

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const parsed = orderStatusSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const status = parsed.data.status;

    const { id } = await params;
    const order = await prisma.order.findUnique({ where: { id } });
    if (!order || (order.customerId !== user.id && order.carrierId !== user.id)) return notFound();

    const rule = TRANSITIONS[status];
    const actorId = rule.by === "carrier" ? order.carrierId : order.customerId;
    if (actorId !== user.id) return forbidden("Цю дію виконує інша сторона замовлення");
    if (order.status !== rule.from) return conflict("Неможливо змінити статус з поточного");

    const updated = await prisma.$transaction(async (tx) => {
      const o = await tx.order.update({
        where: { id },
        data: { status, completedAt: status === "COMPLETED" ? new Date() : undefined },
      });
      // Статус груза держим в синхроне с заказом
      await tx.cargo.update({ where: { id: order.cargoId }, data: { status } });

      // Машина освобождается после доставки — раньше она оставалась "занятой" навсегда
      if (status === "DELIVERED") {
        const accepted = await tx.offer.findFirst({
          where: { cargoId: order.cargoId, status: "accepted" },
          select: { vehicleId: true },
        });
        if (accepted?.vehicleId) {
          await tx.vehicle.update({ where: { id: accepted.vehicleId }, data: { isAvailable: true } });
        }
      }
      return o;
    });

    return NextResponse.json({ message: "Статус оновлено", order: updated });
  } catch (error) {
    return serverError("Помилка оновлення статусу:", error);
  }
}
