import { NextResponse } from "next/server";
import { getCurrentUser, unauthorized, notFound, forbidden, conflict, serverError } from "../../../../../lib/api";
import { markUnloaded } from "../../../../../lib/orderFlow";
import { notifyOrderEvent } from "../../../../../lib/orderTelegram";
import { suggestBackhaul } from "../../../../../lib/driverSearch";

/**
 * Водій відмічає «Розвантажено» — зупиняє таймер простою, машина звільняється.
 * Статус не змінюється: отримання все одно підтверджує замовник.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const { id } = await params;

    const r = await markUnloaded(user.id, id);
    if (!r.ok) return r.status === 404 ? notFound() : r.status === 403 ? forbidden(r.error) : conflict(r.error!);

    await notifyOrderEvent(id, "UNLOADED", user.id);
    await suggestBackhaul(id);
    return NextResponse.json({ message: r.message });
  } catch (error) {
    return serverError("Помилка відмітки розвантаження:", error);
  }
}
