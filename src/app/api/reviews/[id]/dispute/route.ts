import { NextResponse } from "next/server";
import { prisma } from "../../../../../lib/db";
import {
  getCurrentUser, unauthorized, notFound, forbidden, conflict, validationError, serverError,
} from "../../../../../lib/api";
import { disputeSchema } from "../../../../../lib/validation";

/**
 * Оскарження відгуку: той, про кого відгук, пояснює, чому він несправедливий.
 * Відгук позначається «оскаржується» і далі враховується в рейтингу,
 * поки адміністратор не вирішить (прибрати або залишити).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const { id } = await params;
    const review = await prisma.review.findUnique({ where: { id } });
    if (!review || review.removed) return notFound("Відгук не знайдено");
    if (review.targetId !== user.id) return forbidden("Оскаржити можна лише відгук про себе");
    if (review.disputed) return conflict("Цей відгук уже оскаржується");

    const parsed = disputeSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);

    await prisma.$transaction([
      prisma.review.update({ where: { id }, data: { disputed: true } }),
      prisma.complaint.create({
        data: {
          authorId: user.id,
          targetUserId: review.authorId,
          orderId: review.orderId,
          reviewId: review.id,
          type: "REVIEW_DISPUTE",
          text: parsed.data.text,
        },
      }),
    ]);

    return NextResponse.json({ message: "Відгук оскаржено. Адміністратор розгляне скаргу." }, { status: 201 });
  } catch (error) {
    return serverError("Помилка оскарження:", error);
  }
}
