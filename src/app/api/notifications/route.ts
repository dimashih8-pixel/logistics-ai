import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");

    if (!userId) return NextResponse.json({ error: "Не вказано ID" }, { status: 400 });

    // Проверяем роль пользователя
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (user?.role === "CARRIER") {
      // Для перевозчика: список уведомлений о грузах
      const notifications = await prisma.cargoNotification.findMany({
        where: { carrierId: userId, status: "pending" },
        include: { cargo: true },
        orderBy: { createdAt: "desc" },
      });
      return NextResponse.json(notifications);
    } else {
      // Для заказчика: список предложений по его грузам
      const offers = await prisma.offer.findMany({
        where: {
          cargo: { customerId: userId },
          status: "pending",
        },
        include: {
          cargo: true,
          vehicle: true,
        },
        orderBy: { createdAt: "desc" },
      });
      // Возвращаем в формате, похожем на уведомления (чтобы страница не ломалась)
      return NextResponse.json(offers.map(o => ({
        id: o.id,
        cargo: o.cargo,
        createdAt: o.createdAt,
        type: "OFFER"
      })));
    }
  } catch (error) {
    console.error("Помилка отримання уведомлень:", error);
    return NextResponse.json({ error: "Помилка" }, { status: 500 });
  }
}
export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Не вказано ID уведомлення" }, { status: 400 });
    }

    await prisma.cargoNotification.delete({
      where: { id },
    });

    return NextResponse.json({ message: "Уведомлення видалено" });
  } catch (error) {
    console.error("Помилка видалення уведомлення:", error);
    return NextResponse.json({ error: "Помилка сервера" }, { status: 500 });
  }
}