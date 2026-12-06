import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";
import { getCurrentUser, unauthorized, badRequest, notFound, serverError } from "../../../lib/api";
import { dispatcherTick } from "../../../lib/matching";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    // Заодно даємо AI-диспетчеру розширити радіус для вантажів без пропозицій
    await dispatcherTick().catch((e) => console.error("dispatcherTick:", e));

    if (user.role === "CARRIER") {
      // Для перевозчика: актуальные уведомления о подходящих грузах
      const notifications = await prisma.cargoNotification.findMany({
        where: {
          carrierId: user.id,
          status: "pending",
          expiresAt: { gt: new Date() },
          cargo: { status: "PUBLISHED" },
        },
        include: { cargo: true },
        orderBy: { createdAt: "desc" },
      });

      // Замовлення, де перевізника обрали і чекають його відповіді — найважливіше, тому першими
      const awaiting = await prisma.order.findMany({
        where: { carrierId: user.id, status: "CARRIER_SELECTED" },
        include: { cargo: true },
        orderBy: { createdAt: "desc" },
      });

      const strip = (c: any) => ({ ...c, contactPhone: null });
      return NextResponse.json([
        ...awaiting.map((o) => ({
          id: o.id,
          type: "SELECTED",
          orderId: o.id,
          price: o.finalPrice,
          cargo: strip(o.cargo),
          createdAt: o.createdAt,
        })),
        ...notifications.map((n) => ({ ...n, type: "CARGO", cargo: strip(n.cargo) })),
      ]);
    }

    // Для заказчика: новые предложения по его грузам
    const offers = await prisma.offer.findMany({
      where: { cargo: { customerId: user.id }, status: "pending" },
      include: { cargo: true, vehicle: true },
      orderBy: { createdAt: "desc" },
    });
    // В формате, похожем на уведомления (чтобы страница не ломалась)
    return NextResponse.json(
      offers.map((o) => ({ id: o.id, cargo: o.cargo, price: o.price, createdAt: o.createdAt, type: "OFFER" }))
    );
  } catch (error) {
    return serverError("Помилка отримання уведомлень:", error);
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const id = new URL(req.url).searchParams.get("id");
    if (!id) return badRequest("Не вказано ID сповіщення");

    // Удаляем только своё уведомление
    const result = await prisma.cargoNotification.deleteMany({ where: { id, carrierId: user.id } });
    if (result.count === 0) return notFound();

    return NextResponse.json({ message: "Сповіщення видалено" });
  } catch (error) {
    return serverError("Помилка видалення уведомлення:", error);
  }
}
