import { NextResponse } from "next/server";
import { limit, clientIp } from "../../../lib/rateLimit";
import { prisma } from "../../../lib/db";
import {
  getCurrentUser, unauthorized, notFound, badRequest, conflict, validationError, serverError,
} from "../../../lib/api";
import { complaintSchema } from "../../../lib/validation";

// Мої скарги (подані мною) — зі статусом розгляду
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const complaints = await prisma.complaint.findMany({
      where: { authorId: user.id },
      orderBy: { createdAt: "desc" },
      include: { targetUser: { select: { name: true } } },
    });
    return NextResponse.json(complaints);
  } catch (error) {
    return serverError("Помилка отримання скарг:", error);
  }
}

/**
 * Скарга на іншу сторону замовлення (orderId) або на користувача (targetUserId).
 * На користувача без спільного замовлення — лише тип FRAUD (підозра на шахрайство),
 * щоб скаргами не можна було "топити" випадкових людей.
 */
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const limited = await limit(`complaint:${user.id}`, 10, 3600);
    if (limited) return limited;

    const parsed = complaintSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { type, text, orderId, targetUserId } = parsed.data;

    let target: string | undefined = targetUserId;
    if (orderId) {
      const order = await prisma.order.findUnique({ where: { id: orderId }, select: { customerId: true, carrierId: true } });
      if (!order || (order.customerId !== user.id && order.carrierId !== user.id)) return notFound("Замовлення не знайдено");
      target = order.customerId === user.id ? order.carrierId : order.customerId;
    } else {
      if (!target) return badRequest("Вкажіть замовлення або користувача");
      if (type !== "FRAUD") return badRequest("Без замовлення можна поскаржитися лише на шахрайство");
      const exists = await prisma.user.findUnique({ where: { id: target }, select: { id: true } });
      if (!exists) return notFound("Користувача не знайдено");
    }
    if (target === user.id) return badRequest("Не можна скаржитися на себе");

    // Не більше однієї відкритої скарги на ту саму людину від того самого автора
    const open = await prisma.complaint.findFirst({
      where: { authorId: user.id, targetUserId: target, status: "OPEN", ...(orderId ? { orderId } : {}) },
    });
    if (open) return conflict("Ваша скарга вже на розгляді");

    const complaint = await prisma.complaint.create({
      data: { authorId: user.id, targetUserId: target!, orderId: orderId ?? null, type, text },
    });
    return NextResponse.json({ message: "Скаргу надіслано. Адміністратор розгляне її.", complaint }, { status: 201 });
  } catch (error) {
    return serverError("Помилка скарги:", error);
  }
}
