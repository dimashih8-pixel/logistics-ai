import { NextResponse } from "next/server";
import { prisma } from "../../../../../lib/db";
import {
  getCurrentUser, unauthorized, notFound, conflict, validationError, serverError,
} from "../../../../../lib/api";
import { orderRespondSchema } from "../../../../../lib/validation";

class RespondConflict extends Error {}

/**
 * Відповідь на вибір перевізника.
 * - Перевізник: accept=true -> замовлення підтверджене; accept=false -> відмова.
 * - Замовник: accept=false -> скасувати свій вибір, поки перевізник не відповів.
 * При відмові або скасуванні вантаж повертається на біржу, інші пропозиції лишаються чинними.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const parsed = orderRespondSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { accept, note } = parsed.data;

    const { id } = await params;
    const order = await prisma.order.findUnique({ where: { id } });
    if (!order || (order.customerId !== user.id && order.carrierId !== user.id)) return notFound();
    if (order.status !== "CARRIER_SELECTED") return conflict("Замовлення вже не очікує відповіді");

    const isCarrier = order.carrierId === user.id;
    if (accept && !isCarrier) return conflict("Підтвердити може лише перевізник");

    try {
      if (accept) {
        await prisma.$transaction(async (tx) => {
          const res = await tx.order.updateMany({
            where: { id, status: "CARRIER_SELECTED" },
            data: { status: "CONFIRMED" },
          });
          if (res.count === 0) throw new RespondConflict("Замовлення вже змінено");

          if (order.vehicleId) {
            const busy = await tx.vehicle.updateMany({
              where: { id: order.vehicleId, isAvailable: true },
              data: { isAvailable: false },
            });
            if (busy.count === 0) {
              throw new RespondConflict("Ця машина вже зайнята іншим замовленням. Відмовтеся або звільніть машину.");
            }
          }

          await tx.cargo.update({ where: { id: order.cargoId }, data: { status: "CONFIRMED" } });
          if (order.offerId) {
            await tx.offer.update({ where: { id: order.offerId }, data: { status: "accepted" } });
          }
          await tx.offer.updateMany({
            where: { cargoId: order.cargoId, status: "pending" },
            data: { status: "rejected" },
          });
          // AI-диспетчер більше не розсилає цей вантаж
          await tx.cargoNotification.updateMany({
            where: { cargoId: order.cargoId, status: "pending" },
            data: { status: "expired" },
          });
          await tx.orderEvent.create({
            data: { orderId: id, status: "CONFIRMED", actorId: user.id, note: note ?? "Перевізник підтвердив замовлення" },
          });
        });
        return NextResponse.json({ message: "Замовлення підтверджено" });
      }

      // Відмова перевізника або скасування вибору замовником
      await prisma.$transaction(async (tx) => {
        const res = await tx.order.deleteMany({ where: { id, status: "CARRIER_SELECTED" } });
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

      return NextResponse.json({
        message: isCarrier ? "Ви відмовилися від замовлення" : "Вибір перевізника скасовано",
      });
    } catch (e) {
      if (e instanceof RespondConflict) return conflict(e.message);
      throw e;
    }
  } catch (error) {
    return serverError("Помилка відповіді на замовлення:", error);
  }
}
