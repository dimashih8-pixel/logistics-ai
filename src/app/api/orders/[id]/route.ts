import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        cargo: true,
        customer: { select: { name: true, phone: true } },
        carrier: { select: { name: true, phone: true } },
      },
    });
    if (!order) return NextResponse.json({ error: "Не знайдено" }, { status: 404 });
    return NextResponse.json(order);
  } catch (error) {
    return NextResponse.json({ error: "Помилка сервера" }, { status: 500 });
  }
}
// Обновление статуса заказа (В дорозі, Доставлено, Завершено)
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { status } = await req.json();

    if (!status) {
      return NextResponse.json({ error: "Не вказано статус" }, { status: 400 });
    }

    const order = await prisma.order.update({
      where: { id },
      data: { status },
    });

    return NextResponse.json({ message: "Статус оновлено", order });
  } catch (error) {
    console.error("Помилка оновлення статусу:", error);
    return NextResponse.json({ error: "Помилка сервера" }, { status: 500 });
  }
}