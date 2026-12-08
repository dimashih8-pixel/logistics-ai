import { prisma } from "./db";
import { guiltyCounts } from "./incidentFlow";

/**
 * Репутація — лише з реальних даних платформи:
 * відгуки за завершеними замовленнями, завершені / скасовані перевезення,
 * запізнення на завантаження і підтверджені адміністратором скарги.
 */

/** Перерахувати рейтинг користувача з його відгуків (прибрані адміністратором не враховуються) */
export async function recomputeRating(userId: string) {
  const agg = await prisma.review.aggregate({
    where: { targetId: userId, removed: false },
    _avg: { rating: true },
    _count: { _all: true },
  });
  const count = agg._count._all;
  const rating = count ? Math.round((agg._avg.rating ?? 0) * 10) / 10 : 0;
  await prisma.user.update({ where: { id: userId }, data: { rating, ratingCount: count } });
  return { rating, count };
}

export type ReliabilityStats = {
  completedOrders: number;
  cancelledOrders: number;
  lateOrders: number;
  confirmedComplaints: number;
};

/**
 * Показники надійності для кількох перевізників одним набором запитів.
 * Запізнення: водій відмітив «Прибув на завантаження» пізніше, ніж закінчилась дата завантаження.
 */
export async function reliabilityFor(userIds: string[]): Promise<Map<string, ReliabilityStats>> {
  const ids = [...new Set(userIds)];
  const result = new Map<string, ReliabilityStats>(
    ids.map((id) => [id, { completedOrders: 0, cancelledOrders: 0, lateOrders: 0, confirmedComplaints: 0 }])
  );
  if (ids.length === 0) return result;

  const [completed, cancelled, arrivals, complaints] = await Promise.all([
    prisma.order.groupBy({ by: ["carrierId"], where: { carrierId: { in: ids }, status: "COMPLETED" }, _count: { _all: true } }),
    // «Скасовано» — лише зриви з вини перевізника (форс-мажор і зриви з вини замовника не рахуються)
    guiltyCounts(ids).catch(() => new Map<string, number>()),
    prisma.orderEvent.findMany({
      where: { status: "ARRIVED_LOADING", order: { carrierId: { in: ids } } },
      select: { createdAt: true, order: { select: { carrierId: true, cargo: { select: { loadingDate: true } } } } },
    }),
    prisma.complaint.groupBy({
      by: ["targetUserId"],
      where: { targetUserId: { in: ids }, status: "CONFIRMED" },
      _count: { _all: true },
    }),
  ]);

  for (const c of completed) result.get(c.carrierId)!.completedOrders = c._count._all;
  for (const [id, n] of cancelled) result.get(id)!.cancelledOrders = n;
  for (const c of complaints) result.get(c.targetUserId)!.confirmedComplaints = c._count._all;
  for (const a of arrivals) {
    // Дата завантаження зберігається як день; запізнення — якщо прибув після кінця цього дня
    const deadline = new Date(a.order.cargo.loadingDate.getTime() + 24 * 3600_000);
    if (a.createdAt > deadline) result.get(a.order.carrierId)!.lateOrders++;
  }
  return result;
}
