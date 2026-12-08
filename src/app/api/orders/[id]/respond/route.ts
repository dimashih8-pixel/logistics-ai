import { NextResponse } from "next/server";
import { prisma } from "../../../../../lib/db";
import { getCurrentUser, unauthorized, notFound, forbidden, conflict, validationError, serverError } from "../../../../../lib/api";
import { orderRespondSchema } from "../../../../../lib/validation";
import { respondOrder } from "../../../../../lib/orderFlow";
import { notifyOrderDeclined, notifyOrderEvent } from "../../../../../lib/orderTelegram";

/**
 * Відповідь на вибір перевізника (логіка — у lib/orderFlow.ts).
 * При відмові або скасуванні вантаж повертається на біржу, інші пропозиції лишаються чинними.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const parsed = orderRespondSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { accept, note } = parsed.data;
    const { id } = await params;

    // Для сповіщення після відмови (замовлення видаляється)
    const before = await prisma.order.findUnique({ where: { id }, select: { customerId: true, carrierId: true, cargoId: true } });

    const r = await respondOrder(user.id, id, accept, note);
    if (!r.ok) return r.status === 404 ? notFound() : r.status === 403 ? forbidden(r.error) : conflict(r.error!);

    if (accept) await notifyOrderEvent(id, "CONFIRMED", user.id);
    else if (before) await notifyOrderDeclined(before, before.carrierId === user.id);
    return NextResponse.json({ message: r.message });
  } catch (error) {
    return serverError("Помилка відповіді на замовлення:", error);
  }
}
