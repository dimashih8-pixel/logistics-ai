import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "../../../../lib/db";
import { requireAdmin, notFound, conflict, validationError, serverError } from "../../../../lib/api";
import { recomputeRating } from "../../../../lib/reputation";
import { logAdmin } from "../../../../lib/adminLog";

// Скарги: спершу відкриті
export async function GET(req: Request) {
  try {
    const { error } = await requireAdmin();
    if (error) return error;

    const status = new URL(req.url).searchParams.get("status");
    const complaints = await prisma.complaint.findMany({
      where: status ? { status: status as any } : {},
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 200,
      include: {
        author: { select: { id: true, name: true, email: true, role: true } },
        targetUser: { select: { id: true, name: true, email: true, role: true, isBlocked: true } },
        order: { select: { id: true, status: true, cargo: { select: { fromCity: true, toCity: true } } } },
      },
    });

    // Для оскаржень відгуків — сам відгук
    const reviewIds = complaints.map((c) => c.reviewId).filter(Boolean) as string[];
    const reviews = reviewIds.length
      ? await prisma.review.findMany({ where: { id: { in: reviewIds } }, select: { id: true, rating: true, text: true, removed: true } })
      : [];
    const reviewById = new Map(reviews.map((r) => [r.id, r]));

    return NextResponse.json(complaints.map((c) => ({ ...c, review: c.reviewId ? reviewById.get(c.reviewId) ?? null : null })));
  } catch (e) {
    return serverError("admin complaints:", e);
  }
}

const resolveSchema = z.object({
  complaintId: z.string().min(1),
  decision: z.enum(["CONFIRMED", "REJECTED"]),
  adminNote: z.string().trim().min(3, "напишіть коротке пояснення рішення").max(1000),
});

/**
 * Рішення по скарзі. Для оскарження відгуку:
 *  - CONFIRMED (скаргу підтверджено) -> відгук прибирається і рейтинг перераховується;
 *  - REJECTED -> відгук лишається, позначка «оскаржується» знімається.
 */
export async function PATCH(req: Request) {
  try {
    const { user, error } = await requireAdmin();
    if (error) return error;

    const parsed = resolveSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { complaintId, decision, adminNote } = parsed.data;

    const c = await prisma.complaint.findUnique({ where: { id: complaintId } });
    if (!c) return notFound("Скаргу не знайдено");
    if (c.status !== "OPEN") return conflict("Скаргу вже розглянуто");

    await prisma.complaint.update({
      where: { id: complaintId },
      data: { status: decision, adminNote, resolvedAt: new Date() },
    });

    if (c.type === "REVIEW_DISPUTE" && c.reviewId) {
      const review = await prisma.review.update({
        where: { id: c.reviewId },
        data: decision === "CONFIRMED" ? { removed: true, disputed: false } : { disputed: false },
      });
      await recomputeRating(review.targetId);
    }

    await logAdmin(user!.id, `complaint_${decision.toLowerCase()}`, "complaint", complaintId, adminNote);
    return NextResponse.json({ message: decision === "CONFIRMED" ? "Скаргу підтверджено" : "Скаргу відхилено" });
  } catch (e) {
    return serverError("admin complaint resolve:", e);
  }
}
