import { NextResponse } from "next/server";
import { prisma } from "../../../../../lib/db";
import {
  getCurrentUser, unauthorized, notFound, conflict, validationError, serverError,
} from "../../../../../lib/api";
import { reviewSchema } from "../../../../../lib/validation";
import { recomputeRating } from "../../../../../lib/reputation";

/**
 * Відгук про іншу сторону замовлення.
 * Захист від накрутки: лише учасник цього замовлення, лише після завершення,
 * один відгук від кожної сторони (унікальний індекс у базі), про себе — неможливо.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const { id } = await params;
    const order = await prisma.order.findUnique({
      where: { id },
      select: { customerId: true, carrierId: true, status: true },
    });
    if (!order || (order.customerId !== user.id && order.carrierId !== user.id)) return notFound();
    if (order.status !== "COMPLETED") return conflict("Відгук можна залишити після завершення замовлення");

    const targetId = order.customerId === user.id ? order.carrierId : order.customerId;
    if (targetId === user.id) return conflict("Не можна оцінювати себе");

    const parsed = reviewSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);

    const existing = await prisma.review.findUnique({ where: { orderId_authorId: { orderId: id, authorId: user.id } } });
    if (existing) return conflict("Ви вже залишили відгук за цим замовленням");

    const review = await prisma.review.create({
      data: { orderId: id, authorId: user.id, targetId, rating: parsed.data.rating, text: parsed.data.text },
    });
    await recomputeRating(targetId);

    return NextResponse.json({ message: "Дякуємо за відгук!", review }, { status: 201 });
  } catch (error) {
    return serverError("Помилка відгуку:", error);
  }
}
