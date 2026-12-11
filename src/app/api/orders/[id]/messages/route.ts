import { NextResponse } from "next/server";
import { limit, clientIp } from "../../../../../lib/rateLimit";
import { prisma } from "../../../../../lib/db";
import {
  getCurrentUser, unauthorized, notFound, conflict, validationError, serverError,
} from "../../../../../lib/api";
import { messageSchema } from "../../../../../lib/validation";
import { isConfirmedStage } from "../../../../../lib/orderStatus";

async function loadOrderForUser(id: string, userId: string) {
  const order = await prisma.order.findUnique({
    where: { id },
    select: { customerId: true, carrierId: true, status: true },
  });
  if (!order || (order.customerId !== userId && order.carrierId !== userId)) return null;
  return order;
}

// Повідомлення замовлення. ?after=<ISO-дата> — лише нові (сторінка опитує кожні кілька секунд).
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const { id } = await params;
    // Адміністратор може читати чат для розгляду скарг
    const order =
      user.role === "ADMIN"
        ? await prisma.order.findUnique({ where: { id }, select: { customerId: true, carrierId: true, status: true } })
        : await loadOrderForUser(id, user.id);
    if (!order) return notFound();
    if (!isConfirmedStage(order.status)) return NextResponse.json([]);

    const afterRaw = new URL(req.url).searchParams.get("after");
    const after = afterRaw ? new Date(afterRaw) : null;

    const messages = await prisma.message.findMany({
      where: { orderId: id, ...(after && !isNaN(after.getTime()) ? { createdAt: { gt: after } } : {}) },
      orderBy: { createdAt: "asc" },
      take: 500,
      select: { id: true, text: true, createdAt: true, senderId: true, sender: { select: { name: true } } },
    });

    return NextResponse.json(messages.map((m) => ({ ...m, mine: m.senderId === user.id })));
  } catch (error) {
    return serverError("Помилка отримання повідомлень:", error);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const limited = await limit(`msg:${user.id}`, 60, 600, "Забагато повідомлень. Зачекайте хвилину.");
    if (limited) return limited;

    const { id } = await params;
    const order = await loadOrderForUser(id, user.id);
    if (!order) return notFound();
    if (!isConfirmedStage(order.status)) return conflict("Чат відкриється після підтвердження замовлення");
    if (order.status === "COMPLETED") return conflict("Замовлення завершено, чат закрито");

    const parsed = messageSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);

    const message = await prisma.message.create({
      data: { orderId: id, senderId: user.id, text: parsed.data.text },
      select: { id: true, text: true, createdAt: true, senderId: true, sender: { select: { name: true } } },
    });

    return NextResponse.json({ ...message, mine: true }, { status: 201 });
  } catch (error) {
    return serverError("Помилка надсилання повідомлення:", error);
  }
}
