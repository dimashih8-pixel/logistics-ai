import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";
import {
  getCurrentUser, unauthorized, forbidden, notFound, conflict, validationError, serverError,
} from "../../../lib/api";
import { orderCreateSchema } from "../../../lib/validation";

class OrderConflict extends Error {}

// Заказчик принимает предложение -> создаётся заказ.
// Все данные (перевозчик, машина, цена) берём из самого предложения, а не из запроса.
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const parsed = orderCreateSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);

    const offer = await prisma.offer.findUnique({
      where: { id: parsed.data.offerId },
      include: { cargo: { select: { id: true, customerId: true } } },
    });
    if (!offer) return notFound("Пропозицію не знайдено");
    if (offer.cargo.customerId !== user.id) return forbidden();
    if (offer.status !== "pending") return conflict("Ця пропозиція вже неактуальна");

    try {
      const order = await prisma.$transaction(async (tx) => {
        // Атомарно "забираем" груз: если два запроса придут одновременно,
        // второй увидит count = 0 и не создаст второй заказ.
        const taken = await tx.cargo.updateMany({
          where: { id: offer.cargoId, status: "PUBLISHED" },
          data: { status: "CONFIRMED" },
        });
        if (taken.count === 0) throw new OrderConflict("Вантаж вже не доступний");

        if (offer.vehicleId) {
          const busy = await tx.vehicle.updateMany({
            where: { id: offer.vehicleId, isAvailable: true },
            data: { isAvailable: false },
          });
          if (busy.count === 0) throw new OrderConflict("Машина перевізника вже зайнята");
        }

        await tx.offer.updateMany({
          where: { cargoId: offer.cargoId, id: { not: offer.id } },
          data: { status: "rejected" },
        });
        await tx.offer.update({ where: { id: offer.id }, data: { status: "accepted" } });

        // Уведомления по этому грузу больше не нужны
        await tx.cargoNotification.updateMany({
          where: { cargoId: offer.cargoId, status: "pending" },
          data: { status: "expired" },
        });

        return tx.order.create({
          data: {
            cargoId: offer.cargoId,
            customerId: user.id,
            carrierId: offer.carrierId,
            finalPrice: offer.price,
            status: "CONFIRMED",
          },
        });
      });

      return NextResponse.json({ message: "Замовлення створено", order }, { status: 201 });
    } catch (e) {
      if (e instanceof OrderConflict) return conflict(e.message);
      throw e;
    }
  } catch (error) {
    return serverError("Помилка створення замовлення:", error);
  }
}

// Заказы текущего пользователя (как заказчика или как перевозчика)
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const orders = await prisma.order.findMany({
      where: { OR: [{ customerId: user.id }, { carrierId: user.id }] },
      include: {
        cargo: true,
        customer: { select: { name: true, phone: true } },
        carrier: { select: { name: true, phone: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(orders);
  } catch (error) {
    return serverError("Помилка отримання замовлень:", error);
  }
}
