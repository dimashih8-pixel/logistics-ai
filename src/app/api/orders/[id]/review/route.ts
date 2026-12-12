import { NextResponse } from "next/server";
import {
  getCurrentUser, unauthorized, notFound, conflict, validationError, serverError,
} from "../../../../../lib/api";
import { reviewSchema } from "../../../../../lib/validation";
import { leaveReview } from "../../../../../lib/reviews";

/**
 * Відгук про іншу сторону замовлення.
 * Захист від накрутки — у lib/reviews.ts (спільний з Telegram-кнопками оцінки).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const { id } = await params;
    const parsed = reviewSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);

    const r = await leaveReview(user.id, id, parsed.data.rating, parsed.data.text);
    if (!r.ok) return r.status === 404 ? notFound() : conflict(r.error!);

    return NextResponse.json({ message: "Дякуємо за відгук!", review: r.review }, { status: 201 });
  } catch (error) {
    return serverError("Помилка відгуку:", error);
  }
}
