// Відгук про іншу сторону замовлення — спільна логіка для сайту і Telegram-кнопок оцінки.
import { prisma } from "./db";
import { recomputeRating } from "./reputation";

export type ReviewResult = { ok: boolean; status?: 404 | 409; error?: string; review?: any };

/**
 * Захист від накрутки: лише учасник цього замовлення, лише після завершення,
 * один відгук від кожної сторони (унікальний індекс у базі), про себе — неможливо.
 */
export async function leaveReview(userId: string, orderId: string, rating: number, text?: string | null): Promise<ReviewResult> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { customerId: true, carrierId: true, status: true },
  });
  if (!order || (order.customerId !== userId && order.carrierId !== userId)) return { ok: false, status: 404, error: "Замовлення не знайдено" };
  if (order.status !== "COMPLETED") return { ok: false, status: 409, error: "Відгук можна залишити після завершення замовлення" };

  const targetId = order.customerId === userId ? order.carrierId : order.customerId;
  if (targetId === userId) return { ok: false, status: 409, error: "Не можна оцінювати себе" };
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { ok: false, status: 409, error: "Оцінка від 1 до 5" };

  const existing = await prisma.review.findUnique({ where: { orderId_authorId: { orderId, authorId: userId } } });
  if (existing) return { ok: false, status: 409, error: "Ви вже залишили відгук за цим замовленням" };

  try {
    const review = await prisma.review.create({ data: { orderId, authorId: userId, targetId, rating, text: text ?? null } });
    await recomputeRating(targetId);
    return { ok: true, review };
  } catch (e: any) {
    if (e?.code === "P2002") return { ok: false, status: 409, error: "Ви вже залишили відгук за цим замовленням" };
    throw e;
  }
}

export const stars = (n: number) => "⭐".repeat(n);
