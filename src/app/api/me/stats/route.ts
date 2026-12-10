import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";
import { getCurrentUser, unauthorized, serverError } from "../../../../lib/api";
import { kyivDayStart } from "../../../../lib/archive";

const DONE = ["DELIVERED", "COMPLETED"];
const ACTIVE = ["CARRIER_SELECTED", "CONFIRMED", "ARRIVED_LOADING", "LOADED", "IN_TRANSIT", "ARRIVED_UNLOADING"];

/** Початок поточного місяця за Києвом */
function monthStart() {
  const d = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Kyiv" }).slice(0, 8) + "01";
  return kyivDayStart(new Date(`${d}T12:00:00Z`));
}

// Особиста статистика для кабінету
export async function GET() {
  try {
    const me = await getCurrentUser();
    if (!me) return unauthorized();
    const month = monthStart();
    const u = await prisma.user.findUnique({ where: { id: me.id }, select: { rating: true, ratingCount: true } });

    if (me.role === "CARRIER") {
      const done = { carrierId: me.id, status: { in: DONE as any }, isDemo: false };
      const [trips, tripsMonth, sumAll, sumMonth, active, kmAgg] = await Promise.all([
        prisma.order.count({ where: done }),
        prisma.order.count({ where: { ...done, updatedAt: { gte: month } } }),
        prisma.order.aggregate({ where: done, _sum: { finalPrice: true, waitCharge: true } }),
        prisma.order.aggregate({ where: { ...done, updatedAt: { gte: month } }, _sum: { finalPrice: true, waitCharge: true } }),
        prisma.order.count({ where: { carrierId: me.id, status: { in: ACTIVE as any } } }),
        prisma.cargo.aggregate({ where: { order: { carrierId: me.id, status: { in: DONE as any }, isDemo: false } }, _sum: { distanceKm: true } }),
      ]);
      const earned = (s: typeof sumAll) => (s._sum.finalPrice || 0) + (s._sum.waitCharge || 0);
      return NextResponse.json({
        role: "CARRIER",
        trips,
        tripsMonth,
        earnedMonth: earned(sumMonth),
        earnedTotal: earned(sumAll),
        km: kmAgg._sum.distanceKm || 0,
        active,
        rating: u?.rating || 0,
        ratingCount: u?.ratingCount || 0,
      });
    }

    const [published, delivered, deliveredMonth, spentMonth, perKmRows] = await Promise.all([
      prisma.cargo.count({ where: { customerId: me.id, isDemo: false } }),
      prisma.order.count({ where: { customerId: me.id, status: { in: DONE as any }, isDemo: false } }),
      prisma.order.count({ where: { customerId: me.id, status: { in: DONE as any }, isDemo: false, updatedAt: { gte: month } } }),
      prisma.order.aggregate({ where: { customerId: me.id, status: { in: DONE as any }, isDemo: false, updatedAt: { gte: month } }, _sum: { finalPrice: true, waitCharge: true } }),
      prisma.order.findMany({
        where: { customerId: me.id, status: { in: DONE as any }, isDemo: false, cargo: { distanceKm: { gt: 20 } } },
        select: { finalPrice: true, cargo: { select: { distanceKm: true } } },
        take: 200,
      }),
    ]);
    const perKm = perKmRows.length
      ? Math.round((perKmRows.reduce((s, r) => s + r.finalPrice / (r.cargo.distanceKm || 1), 0) / perKmRows.length) * 10) / 10
      : null;
    return NextResponse.json({
      role: "CUSTOMER",
      published,
      delivered,
      deliveredMonth,
      spentMonth: (spentMonth._sum.finalPrice || 0) + (spentMonth._sum.waitCharge || 0),
      avgPerKm: perKm,
      rating: u?.rating || 0,
      ratingCount: u?.ratingCount || 0,
    });
  } catch (e) {
    return serverError("me stats:", e);
  }
}
