import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";
import {
  getCurrentUser, unauthorized, forbidden, notFound, conflict, validationError, serverError,
} from "../../../lib/api";
import { orderCreateSchema } from "../../../lib/validation";
import { appUrl, notifyUser } from "../../../lib/telegram";

class OrderConflict extends Error {}

// Замовник обирає пропозицію -> замовлення в статусі CARRIER_SELECTED.
// Підтвердженим воно стає тільки після відповіді перевізника (POST /api/orders/[id]/respond).
// Перевізник, машина і ціна беруться з самої пропозиції, а не з запиту.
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
        // Атомарно "забираємо" вантаж: другий одночасний запит отримає count = 0
        const taken = await tx.cargo.updateMany({
          where: { id: offer.cargoId, status: "PUBLISHED" },
          data: { status: "CARRIER_SELECTED" },
        });
        if (taken.count === 0) throw new OrderConflict("Вантаж вже не доступний");

        await tx.offer.update({ where: { id: offer.id }, data: { status: "selected" } });

        return tx.order.create({
          data: {
            cargoId: offer.cargoId,
            customerId: user.id,
            carrierId: offer.carrierId,
            offerId: offer.id,
            vehicleId: offer.vehicleId,
            finalPrice: offer.price,
            waitRatePerHour: offer.waitRatePerHour,
            status: "CARRIER_SELECTED",
            events: {
              create: { status: "CARRIER_SELECTED", actorId: user.id, note: "Замовник обрав перевізника" },
            },
          },
        });
      });

      // Перевізнику — одразу в Telegram, щоб він не пропустив
      await notifyUser(
        offer.carrierId,
        `🎉 <b>Вас обрали перевізником!</b>\nЦіна: <b>${offer.price.toLocaleString("uk-UA")} грн</b>\nПідтвердіть замовлення, поки його не віддали іншому.`,
        [
          [{ text: "✅ Підтвердити замовлення", callback_data: `o:${order.id}:ACCEPT` }],
          [{ text: "🔗 Деталі на сайті", url: `${appUrl()}/uk/dashboard/my-orders/${order.id}` }],
        ]
      ).catch((e) => console.error("Telegram перевізнику:", e));

      return NextResponse.json(
        { message: "Перевізника обрано. Очікуємо його підтвердження.", order },
        { status: 201 }
      );
    } catch (e) {
      if (e instanceof OrderConflict) return conflict(e.message);
      throw e;
    }
  } catch (error) {
    return serverError("Помилка створення замовлення:", error);
  }
}

// Замовлення поточного користувача (як замовника або як перевізника)
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const orders = await prisma.order.findMany({
      where: { OR: [{ customerId: user.id }, { carrierId: user.id }] },
      include: {
        cargo: true,
        customer: { select: { name: true } },
        carrier: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    // У списку телефони не потрібні — вони на сторінці замовлення, після підтвердження
    return NextResponse.json(
      orders.map((o) => ({ ...o, cargo: { ...o.cargo, contactPhone: null } }))
    );
  } catch (error) {
    return serverError("Помилка отримання замовлень:", error);
  }
}
