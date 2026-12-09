import { prisma } from "./db";

/** Ринкова ціна за км по схожих вантажах за останні 60 днів (медіана) */
export async function marketPricePerKm(bodyType?: string) {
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

const round100 = (n: number) => Math.round(n / 100) * 100;

/**
 * Порада щодо ціни вантажу: якщо ціна за км нижча за ринок — скільки варто поставити.
 * null — порадити нічого (немає даних, ціна в ринку чи вища).
 */
export async function priceAdvice(cargo: { bodyType: string; priceOffered: number | null; distanceKm: number | null }) {
  if (!cargo.priceOffered || !cargo.distanceKm || cargo.distanceKm < 20) return null;
  const market = await marketPricePerKm(cargo.bodyType);
  if (!market) return null;
  const ownPerKm = cargo.priceOffered / cargo.distanceKm;
  if (ownPerKm >= market.pricePerKm * 0.95) return null;
  // Трохи вище медіани, щоб вантаж точно помітили
  const suggested = Math.max(round100(market.pricePerKm * 1.05 * cargo.distanceKm), cargo.priceOffered + 100);
  return {
    ownPerKm: Math.round(ownPerKm * 10) / 10,
    marketPerKm: market.pricePerKm,
    samples: market.samples,
    suggested,
  };
}
