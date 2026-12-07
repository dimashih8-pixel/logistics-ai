import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";
import { requireAdmin, serverError } from "../../../../lib/api";

// Загальна статистика платформи
export async function GET() {
  try {
    const { error } = await requireAdmin();
    if (error) return error;

    const since = new Date(Date.now() - 30 * 24 * 3600_000);
    const [byRole, blocked, cargosPublished, cargos30, ordersByStatus, completed, openComplaints, online] = await Promise.all([
      prisma.user.groupBy({ by: ["role"], _count: { _all: true } }),
      prisma.user.count({ where: { isBlocked: true } }),
      prisma.cargo.count({ where: { status: "PUBLISHED" } }),
      prisma.cargo.count({ where: { createdAt: { gt: since } } }),
      prisma.order.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.order.aggregate({ where: { status: "COMPLETED" }, _sum: { finalPrice: true, waitCharge: true }, _count: { _all: true } }),
      prisma.complaint.count({ where: { status: "OPEN" } }),
      prisma.user.count({ where: { role: "CARRIER", isOnline: true } }),
    ]);

    const roles = Object.fromEntries(byRole.map((r) => [r.role, r._count._all]));
    const orders = Object.fromEntries(ordersByStatus.map((o) => [o.status, o._count._all]));
    const active = ["CARRIER_SELECTED", "CONFIRMED", "ARRIVED_LOADING", "LOADED", "IN_TRANSIT", "ARRIVED_UNLOADING", "DELIVERED"]
      .reduce((s, k) => s + (orders[k] ?? 0), 0);

    return NextResponse.json({
      customers: roles.CUSTOMER ?? 0,
      carriers: roles.CARRIER ?? 0,
      carriersOnline: online,
      blocked,
      cargosPublished,
      cargosLast30Days: cargos30,
      ordersActive: active,
      ordersCompleted: completed._count._all,
      turnoverCompleted: (completed._sum.finalPrice ?? 0) + (completed._sum.waitCharge ?? 0),
      complaintsOpen: openComplaints,
    });
  } catch (e) {
    return serverError("admin stats:", e);
  }
}
