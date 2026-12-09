import { NextResponse } from "next/server";
import { prisma } from "../../../../../lib/db";
import { getCurrentUser, unauthorized, notFound, serverError } from "../../../../../lib/api";
import { ensureCargoCoords } from "../../../../../lib/matching";
import { routeLine } from "../../../../../lib/geo";
import { getWimSites, wimsOnLine } from "../../../../../lib/wim";

// Дані для карти маршруту вантажу: точки завантаження/розвантаження і лінія по дорогах
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const { id } = await params;

    const cargo = await prisma.cargo.findUnique({
      where: { id },
      select: { status: true, customerId: true, order: { select: { carrierId: true } } },
    });
    if (!cargo) return notFound();
    // Опублікований вантаж бачать усі, хто увійшов; інші — лише сторони замовлення
    const party = cargo.customerId === user.id || cargo.order?.carrierId === user.id || user.role === "ADMIN";
    if (cargo.status !== "PUBLISHED" && !party) return notFound();

    const c = await ensureCargoCoords(id);
    if (!c || c.fromLat == null || c.toLat == null) return NextResponse.json({ ok: false });
    const from = { lat: c.fromLat, lng: c.fromLng! };
    const to = { lat: c.toLat, lng: c.toLng! };
    const line = await routeLine(from, to);
    // Вагові рамки WIM на маршруті (лише коли є лінія по дорогах)
    const wims = line ? wimsOnLine(line, (await getWimSites().catch(() => ({ sites: [] }))).sites) : [];
    return NextResponse.json({
      ok: true,
      from: { ...from, city: c.fromCity },
      to: { ...to, city: c.toCity },
      line,
      wims,
    });
  } catch (e) {
    return serverError("Карта маршруту:", e);
  }
}
