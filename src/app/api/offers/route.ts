import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const cargoId = searchParams.get("cargoId");
    const carrierId = searchParams.get("carrierId");

    if (cargoId) {
      // Запрос предложений для конкретного груза (для Заказчика)
      const offers = await prisma.offer.findMany({
        where: { cargoId },
        include: { vehicle: true },
        orderBy: { price: "asc" },
      });
      return NextResponse.json(offers);
    } else if (carrierId) {
      // Запрос предложений для конкретного перевозчика (для Перевозчика)
      const offers = await prisma.offer.findMany({
        where: { carrierId },
        include: {
          cargo: { include: { customer: { select: { name: true, phone: true } } } },
          vehicle: true,
        },
        orderBy: { createdAt: "desc" },
      });
      return NextResponse.json(offers);
    } else {
      return NextResponse.json({ error: "Не вказано параметри" }, { status: 400 });
    }
  } catch (error) {
    console.error("Помилка отримання пропозицій:", error);
    return NextResponse.json({ error: "Помилка сервера" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const { cargoId, carrierId, vehicleId, price } = await req.json();

    if (!cargoId || !carrierId || !price || !vehicleId) {
      return NextResponse.json({ error: "Заповніть всі поля" }, { status: 400 });
    }

    const offer = await prisma.offer.create({
      data: {
        cargoId,
        carrierId,
        vehicleId,
        price: Number(price),
      },
    });

    return NextResponse.json({ message: "Пропозицію створено", offer }, { status: 201 });
  } catch (error) {
    console.error("Помилка створення пропозиції:", error);
    return NextResponse.json({ error: "Помилка сервера" }, { status: 500 });
  }
}