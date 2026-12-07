import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";
import { getCurrentUser, unauthorized, forbidden, badRequest, serverError } from "../../../../lib/api";
import { aiConfigured, parseCargoText, AiError } from "../../../../lib/ai";
import { distanceBetween, geocodePlace } from "../../../../lib/geo";

// Не більше 20 розборів на годину з одного акаунта (захист безкоштовного ліміту Gemini)
const LIMIT = 20;
const hits = new Map<string, number[]>();
function tooMany(userId: string) {
  const now = Date.now();
  const recent = (hits.get(userId) || []).filter((t) => now - t < 3600_000);
  if (recent.length >= LIMIT) return true;
  recent.push(now);
  hits.set(userId, recent);
  return false;
}

/** Середня ринкова ціна за км по схожих вантажах за останні 60 днів */
async function marketPricePerKm(bodyType?: string) {
  const since = new Date(Date.now() - 60 * 24 * 3600_000);
  const load = (where: any) =>
    prisma.cargo.findMany({
      where: { isDemo: false, createdAt: { gte: since }, distanceKm: { gt: 20 }, priceOffered: { gt: 0 }, ...where },
      select: { priceOffered: true, distanceKm: true },
      take: 200,
      orderBy: { createdAt: "desc" },
    });
  let rows = bodyType ? await load({ bodyType }) : [];
  if (rows.length < 3) rows = await load({});
  if (rows.length < 3) return null;
  const perKm = rows.map((r) => r.priceOffered! / r.distanceKm!).sort((a, b) => a - b);
  // Медіана — щоб один дуже дорогий чи дешевий рейс не зсував ціну
  const mid = Math.floor(perKm.length / 2);
  const median = perKm.length % 2 ? perKm[mid] : (perKm[mid - 1] + perKm[mid]) / 2;
  return { pricePerKm: Math.round(median * 10) / 10, samples: rows.length };
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    if (user.role !== "CUSTOMER") return forbidden("Створювати вантажі можуть лише замовники");
    if (!aiConfigured()) {
      return NextResponse.json({ error: "ШІ-диспетчер ще не підключено" }, { status: 503 });
    }

    const body = await req.json().catch(() => ({}));
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (text.length < 10) return badRequest("Опишіть вантаж трохи детальніше");
    if (text.length > 2000) return badRequest("Занадто довгий текст (до 2000 символів)");
    if (tooMany(user.id)) {
      return NextResponse.json({ error: "Забагато запитів. Спробуйте за годину" }, { status: 429 });
    }

    let fields;
    try {
      fields = await parseCargoText(text);
    } catch (e) {
      if (e instanceof AiError) {
        console.error("ШІ-диспетчер:", e.message);
        return NextResponse.json({ error: e.userMessage }, { status: 502 });
      }
      throw e;
    }

    // Відстань і ринкова ціна — якщо відомі обидва міста
    let distanceKm: number | null = null;
    let distanceIsRoad = false;
    if (fields.fromCity && fields.toCity) {
      try {
        const [from, to] = await Promise.all([
          geocodePlace(fields.fromCity, fields.fromAddress),
          geocodePlace(fields.toCity, fields.toAddress),
        ]);
        if (from && to) {
          const d = await distanceBetween(from, to);
          distanceKm = d.km;
          distanceIsRoad = d.isRoad;
        }
      } catch (e) {
        console.error("ШІ-диспетчер: відстань не пораховано", e);
      }
    }

    const market = await marketPricePerKm(fields.bodyType).catch(() => null);
    const suggestedPrice =
      market && distanceKm ? Math.round((market.pricePerKm * distanceKm) / 100) * 100 : null;

    return NextResponse.json({
      fields,
      distanceKm,
      distanceIsRoad,
      market,
      suggestedPrice,
    });
  } catch (error) {
    return serverError("ШІ-диспетчер:", error);
  }
}

/** Чи підключено ШІ — щоб форма знала, чи показувати блок */
export async function GET() {
  return NextResponse.json({ enabled: aiConfigured() });
}
