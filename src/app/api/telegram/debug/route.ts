import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";
import { ensureTelegramSchema } from "../../../../lib/telegram";
import { straightKm } from "../../../../lib/geo";

// Діагностика: чому вантажі не дійшли до перевізників. Доступ — ?key=TELEGRAM_WEBHOOK_SECRET
export async function GET(req: Request) {
  const key = new URL(req.url).searchParams.get("key");
  if (!process.env.TELEGRAM_WEBHOOK_SECRET || key !== process.env.TELEGRAM_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "Немає доступу" }, { status: 403 });
  }
  await ensureTelegramSchema();

  const mask = (e: string | null) => (e ? e.replace(/^(.{2}).*(@.*)$/, "$1***$2") : null);
  const links = await prisma.telegramLink.findMany();
  const linked = new Set(links.map((l) => l.userId));

  const carriers = await prisma.user.findMany({
    where: { role: "CARRIER" },
    select: {
      id: true, email: true, isOnline: true, isBlocked: true,
      vehicles: { select: { id: true, type: true, capacityKg: true, isAvailable: true, status: true, currentLat: true, currentLng: true, currentCity: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  const cargos = await prisma.cargo.findMany({
    where: { isDemo: false },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: {
      id: true, fromCity: true, toCity: true, status: true, bodyType: true, weightKg: true, priceOffered: true,
      fromLat: true, fromLng: true, dispatchRadiusKm: true, dispatchedAt: true, customerId: true, createdAt: true,
      notifications: { select: { carrierId: true, createdAt: true } },
    },
  });

  return NextResponse.json({
    telegram: links.map((l) => ({ user: l.userId, tg: l.name })),
    carriers: carriers.map((c) => ({
      id: c.id,
      email: mask(c.email),
      online: c.isOnline,
      blocked: c.isBlocked,
      telegram: linked.has(c.id),
      vehicles: c.vehicles.map((v) => ({
        type: v.type, capacityKg: v.capacityKg, free: v.isAvailable, status: v.status,
        location: v.currentLat != null ? "є" : v.currentCity ? `місто ${v.currentCity} (без координат)` : "немає",
      })),
    })),
    cargos: cargos.map((g) => ({
      route: `${g.fromCity} → ${g.toCity}`,
      created: g.createdAt,
      status: g.status,
      bodyType: g.bodyType,
      weightKg: g.weightKg,
      price: g.priceOffered,
      pickupCoords: g.fromLat != null,
      radiusKm: g.dispatchRadiusKm,
      dispatchedAt: g.dispatchedAt,
      notifiedCarriers: g.notifications.map((n) => n.carrierId),
      // Для кожного перевізника — що заважає
      check: carriers.map((c) => {
        const reasons: string[] = [];
        if (c.id === g.customerId) reasons.push("це його власний вантаж");
        if (!c.isOnline) reasons.push("перевізник офлайн");
        if (c.isBlocked) reasons.push("заблокований");
        if (c.vehicles.length === 0) reasons.push("немає машин");
        const fit = c.vehicles.filter((v) => {
          const r: string[] = [];
          if (!v.isAvailable || v.status !== "ACTIVE") r.push("машина зайнята/неактивна");
          if (g.bodyType !== "OTHER" && v.type !== g.bodyType) r.push(`кузов ${v.type} ≠ ${g.bodyType}`);
          if (v.capacityKg < g.weightKg) r.push(`вантажність ${v.capacityKg} < ${g.weightKg}`);
          if (g.fromLat != null && v.currentLat != null && g.dispatchRadiusKm) {
            const km = Math.round(straightKm({ lat: v.currentLat, lng: v.currentLng! }, { lat: g.fromLat, lng: g.fromLng! }));
            if (km > g.dispatchRadiusKm) r.push(`далеко: ${km} км > радіус ${g.dispatchRadiusKm}`);
          }
          if (r.length) reasons.push(...r);
          return r.length === 0;
        });
        if (!linked.has(c.id)) reasons.push("Telegram не підключено");
        return {
          carrier: c.id,
          notified: g.notifications.some((n) => n.carrierId === c.id),
          suitableVehicles: fit.length,
          problems: [...new Set(reasons)],
        };
      }),
    })),
  });
}
