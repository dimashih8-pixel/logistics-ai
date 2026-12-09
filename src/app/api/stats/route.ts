import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";

// Публічні лічильники для головної: лише справжні цифри
export const revalidate = 300;

export async function GET() {
  try {
    const [cargos, carriersOnline, trips] = await Promise.all([
      prisma.cargo.count({ where: { status: "PUBLISHED", isDemo: false } }),
      prisma.user.count({ where: { role: "CARRIER", isOnline: true, isBlocked: false } }),
      prisma.order.count({ where: { status: { in: ["DELIVERED", "COMPLETED"] } } }),
    ]);
    return NextResponse.json({ cargos, carriersOnline, trips });
  } catch {
    return NextResponse.json({ cargos: 0, carriersOnline: 0, trips: 0 });
  }
}
