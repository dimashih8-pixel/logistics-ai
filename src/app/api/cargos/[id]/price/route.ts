import { NextResponse } from "next/server";
import { prisma } from "../../../../../lib/db";
import { getCurrentUser, unauthorized, badRequest, notFound, serverError } from "../../../../../lib/api";
import { priceAdvice } from "../../../../../lib/market";
import { updateCargoPrice } from "../../../../../lib/priceHint";

// Порада щодо ціни для сторінки вантажу
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const { id } = await params;
    const c = await prisma.cargo.findUnique({
      where: { id },
      select: { customerId: true, status: true, bodyType: true, priceOffered: true, distanceKm: true, createdAt: true, _count: { select: { offers: true } } },
    });
    if (!c || c.customerId !== user.id) return notFound();
    // Радимо, лише якщо вантаж уже трохи повисів без пропозицій
    if (c.status !== "PUBLISHED" || c._count.offers > 0 || Date.now() - c.createdAt.getTime() < 60 * 60_000) {
      return NextResponse.json({ advice: null });
    }
    return NextResponse.json({ advice: await priceAdvice(c) });
  } catch (e) {
    return serverError("Порада ціни:", e);
  }
}

// Змінити ціну
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const { id } = await params;
    const b = await req.json().catch(() => ({}));
    const r = await updateCargoPrice(user.id, id, Number(b.price));
    if (!r.ok) return r.error === "Вантаж не знайдено" ? notFound() : badRequest(r.error!);
    return NextResponse.json({ message: "Ціну оновлено" });
  } catch (e) {
    return serverError("Зміна ціни:", e);
  }
}
