import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";

export async function POST(req: Request) {
  try {
    const { cargoId, offerId, customerId, carrierId, vehicleId, price } = await req.json();

    // 1. Создаем заказ
    const order = await prisma.order.create({
      data: {
        cargoId,
        customerId,
        carrierId,
        finalPrice: Number(price),
        status: "CONFIRMED",
      },
    });

    // 2. Меняем статус груза
    await prisma.cargo.update({
      where: { id: cargoId },
      data: { status: "CONFIRMED" },
    });

    // 3. Делаем машину занятой
    await prisma.vehicle.update({
      where: { id: vehicleId },
      data: { isAvailable: false },
    });

    // 4. Принимаем это предложение и отклоняем остальные
    await prisma.offer.updateMany({
      where: { cargoId },
      data: { status: "rejected" },
    });
    await prisma.offer.update({
      where: { id: offerId },
      data: { status: "accepted" },
    });

    return NextResponse.json({ message: "Замовлення створено", order }, { status: 201 });
  } catch (error) {
    console.error("Помилка створення замовлення:", error);
    return NextResponse.json({ error: "Помилка сервера" }, { status: 500 });
  }
}
// Получение списка заказов для конкретного пользователя (Заказчика или Перевозчика)
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");

    if (!userId) {
      return NextResponse.json({ error: "Не вказано ID користувача" }, { status: 400 });
    }

    // Ищем заказы, где пользователь либо Заказчик, либо Перевозчик
    const orders = await prisma.order.findMany({
      where: {
        OR: [
          { customerId: userId },
          { carrierId: userId }
        ]
      },
      include: {
        cargo: true,
        customer: { select: { name: true, phone: true } },
        carrier: { select: { name: true, phone: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(orders);
  } catch (error) {
    console.error("Помилка отримання замовлень:", error);
    return NextResponse.json({ error: "Помилка сервера" }, { status: 500 });
  }
}