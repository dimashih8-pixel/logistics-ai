import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";
import { getCurrentUser, unauthorized, notFound, serverError } from "../../../../lib/api";
import { reliabilityFor } from "../../../../lib/reputation";

/**
 * Профіль користувача для інших учасників біржі: ім'я, роль, рейтинг, показники, відгуки.
 * Телефон і email тут не віддаємо — контакти відкриваються лише в підтвердженому замовленні.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const me = await getCurrentUser();
    if (!me) return unauthorized();

    const { id } = await params;
    const user = await prisma.user.findUnique({
      where: { id },
      select: { id: true, name: true, role: true, rating: true, ratingCount: true, isVerified: true, createdAt: true },
    });
    if (!user || user.role === "ADMIN") return notFound("Користувача не знайдено");

    const [stats, asCustomer, reviews] = await Promise.all([
      reliabilityFor([id]),
      prisma.order.count({ where: { customerId: id, status: "COMPLETED" } }),
      prisma.review.findMany({
        where: { targetId: id, removed: false },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true, rating: true, text: true, disputed: true, createdAt: true,
          author: { select: { name: true, role: true } },
          order: { select: { cargo: { select: { fromCity: true, toCity: true } } } },
        },
      }),
    ]);

    return NextResponse.json({
      ...user,
      isMe: me.id === id,
      stats: { ...stats.get(id)!, completedAsCustomer: asCustomer },
      reviews,
    });
  } catch (error) {
    return serverError("Помилка профілю:", error);
  }
}
