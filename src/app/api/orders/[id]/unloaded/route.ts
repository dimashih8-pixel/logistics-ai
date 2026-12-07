import { NextResponse } from "next/server";
import { prisma } from "../../../../../lib/db";
import { getCurrentUser, unauthorized, notFound, forbidden, conflict, serverError } from "../../../../../lib/api";
import { finishedWaitCharge } from "../../../../../lib/downtime";

/**
 * Водій відмічає «Розвантажено» — зупиняє таймер простою на розвантаженні.
 * Статус не змінюється: отримання все одно підтверджує замовник.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const { id } = await params;
    const order = await prisma.order.findUnique({ where: { id } });
    if (!order || (order.customerId !== user.id && order.carrierId !== user.id)) return notFound();
    if (order.carrierId !== user.id) return forbidden("Відмічає водій");
    if (order.status !== "ARRIVED_UNLOADING" || !order.unloadingArrivedAt) return conflict("Спершу відмітьте прибуття на розвантаження");
    if (order.unloadingDoneAt) return conflict("Розвантаження вже відмічено");

    const now = new Date();
    const waitCharge = finishedWaitCharge({ ...order, unloadingDoneAt: now });
    await prisma.$transaction([
      prisma.order.update({ where: { id }, data: { unloadingDoneAt: now, waitCharge } }),
      prisma.orderEvent.create({
        data: { orderId: id, status: "ARRIVED_UNLOADING", actorId: user.id, note: "Розвантажено — таймер простою зупинено" },
      }),
    ]);
    return NextResponse.json({ message: "Розвантаження відмічено" });
  } catch (error) {
    return serverError("Помилка відмітки розвантаження:", error);
  }
}
