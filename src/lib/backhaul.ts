// Зворотне завантаження під час рейсу: машина ще везе вантаж, але водій уже бере наступний — звідти, куди їде.
import { prisma } from "./db";
import { straightKm } from "./geo";

const ACTIVE = ["CARRIER_SELECTED", "CONFIRMED", "ARRIVED_LOADING", "LOADED", "IN_TRANSIT", "ARRIVED_UNLOADING"];
const BACKHAUL_KM = 150; // завантаження нового вантажу — не далі 150 км від розвантаження поточного

/**
 * Чи можна зайнятій машині взяти цей вантаж як зворотний:
 * у машини рівно один активний рейс (не цей вантаж), новий вантаж вантажиться біля його розвантаження
 * і не раніше за дату завантаження поточного рейсу.
 */
export async function backhaulAllowed(vehicleId: string, cargoId: string): Promise<boolean> {
  const [cargo, active] = await Promise.all([
    prisma.cargo.findUnique({ where: { id: cargoId }, select: { fromLat: true, fromLng: true, loadingDate: true } }),
    prisma.order.findMany({
      where: { vehicleId, cargoId: { not: cargoId }, status: { in: ACTIVE as any } },
      select: { cargo: { select: { toLat: true, toLng: true, loadingDate: true } } },
      take: 2,
    }),
  ]);
  if (!cargo || cargo.fromLat == null || cargo.fromLng == null || active.length !== 1) return false;
  const cur = active[0].cargo;
  if (cur.toLat == null || cur.toLng == null) return false;
  if (cargo.loadingDate < cur.loadingDate) return false;
  return straightKm({ lat: cur.toLat, lng: cur.toLng }, { lat: cargo.fromLat, lng: cargo.fromLng }) <= BACKHAUL_KM;
}

/** Орієнтовний день прибуття на розвантаження (YYYY-MM-DD, Київ): дата завантаження + час у дорозі + пів дня запасу */
export function arrivalDay(c: { loadingDate: Date; routeHours: number | null; distanceKm: number | null }) {
  const hours = c.routeHours ?? (c.distanceKm ? c.distanceKm / 60 : 0);
  const at = new Date(Math.max(c.loadingDate.getTime(), Date.now()) + (hours + 12) * 3600_000);
  return at.toLocaleDateString("sv-SE", { timeZone: "Europe/Kyiv" });
}
