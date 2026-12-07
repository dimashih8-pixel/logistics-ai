import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";
import { requireAdmin, serverError } from "../../../../lib/api";

export async function GET(req: Request) {
  try {
    const { error } = await requireAdmin();
    if (error) return error;

    const status = new URL(req.url).searchParams.get("status");
    const orders = await prisma.order.findMany({
      where: status ? { status: status as any } : {},
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        cargo: { select: { fromCity: true, toCity: true, title: true, weightKg: true } },
        customer: { select: { id: true, name: true } },
        carrier: { select: { id: true, name: true } },
        _count: { select: { complaints: true, messages: true } },
      },
    });
    return NextResponse.json(orders);
  } catch (e) {
    return serverError("admin orders:", e);
  }
}
