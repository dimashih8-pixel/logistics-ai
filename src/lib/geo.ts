import { prisma } from "./db";

/**
 * Геодані для AI-диспетчера.
 *
 * Геокодування: OpenStreetMap Nominatim (безкоштовно, без ключа). Правила сервісу:
 * не більше ~1 запиту на секунду і обов'язковий User-Agent. Тому всі результати кешуємо
 * в таблиці GeoCache — кожне місто чи адреса запитується лише один раз.
 *
 * Дорожні відстані: OpenRouteService (безкоштовний тариф, потрібен ключ ORS_API_KEY).
 * Якщо ключа немає або сервіс не відповів — рахуємо по прямій і чесно позначаємо це
 * (isRoad: false), щоб на сайті не видавати пряму відстань за дорожню.
 */

export type Point = { lat: number; lng: number };
export type Distance = { km: number; hours: number | null; isRoad: boolean };

const TIMEOUT_MS = 4000;

async function fetchWithTimeout(url: string, init: RequestInit = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal, cache: "no-store" });
  } finally {
    clearTimeout(t);
  }
}

/** Відстань по прямій, км */
export function straightKm(a: Point, b: Point) {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const normalize = (q: string) => q.trim().toLowerCase().replace(/\s+/g, " ");

/** Координати міста, села чи адреси в Україні. null — якщо не знайдено або сервіс недоступний. */
export async function geocode(query: string): Promise<Point | null> {
  const key = normalize(query);
  if (key.length < 2) return null;

  const cached = await prisma.geoCache.findUnique({ where: { query: key } });
  if (cached) return { lat: cached.lat, lng: cached.lng };

  try {
    const url =
      "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=ua&accept-language=uk&q=" +
      encodeURIComponent(query);
    const contact = process.env.GEOCODER_EMAIL ? ` (${process.env.GEOCODER_EMAIL})` : "";
    const res = await fetchWithTimeout(url, { headers: { "User-Agent": `LogisticsAI/1.0${contact}` } });
    if (!res.ok) return null;
    const data = await res.json();
    const hit = Array.isArray(data) ? data[0] : null;
    if (!hit) return null;

    const point = { lat: Number(hit.lat), lng: Number(hit.lon) };
    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return null;

    await prisma.geoCache
      .create({ data: { query: key, lat: point.lat, lng: point.lng, label: hit.display_name ?? null } })
      .catch(() => {}); // паралельний запит міг уже записати — не страшно
    return point;
  } catch (e) {
    console.error("Геокодування не вдалося:", query, e);
    return null;
  }
}

/** Спершу точна адреса в місті, якщо не знайшлася — просто місто */
export async function geocodePlace(city: string, address?: string | null) {
  if (address) {
    const exact = await geocode(`${address}, ${city}`);
    if (exact) return exact;
  }
  return geocode(city);
}

/**
 * Відстані від кількох точок до однієї (напр. машини -> місце завантаження).
 * Один запит до OpenRouteService на всі точки; без ключа — по прямій.
 */
export async function distancesTo(sources: Point[], dest: Point): Promise<Distance[]> {
  const fallback = () => sources.map((s) => ({ km: Math.round(straightKm(s, dest)), hours: null, isRoad: false }));
  if (sources.length === 0) return [];

  const apiKey = process.env.ORS_API_KEY;
  if (!apiKey) return fallback();

  try {
    const locations = [...sources, dest].map((p) => [p.lng, p.lat]);
    const res = await fetchWithTimeout("https://api.openrouteservice.org/v2/matrix/driving-hgv", {
      method: "POST",
      headers: { Authorization: apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        locations,
        sources: sources.map((_, i) => i),
        destinations: [sources.length],
        metrics: ["distance", "duration"],
        units: "km",
      }),
    });
    if (!res.ok) {
      console.error("OpenRouteService:", res.status, await res.text().catch(() => ""));
      return fallback();
    }
    const data = await res.json();
    return sources.map((s, i) => {
      const km = data.distances?.[i]?.[0];
      const sec = data.durations?.[i]?.[0];
      // Маршрут не знайдено (напр. точка в полі без доріг) — по прямій для цієї точки
      if (typeof km !== "number") return { km: Math.round(straightKm(s, dest)), hours: null, isRoad: false };
      return { km: Math.round(km), hours: typeof sec === "number" ? Math.round((sec / 3600) * 10) / 10 : null, isRoad: true };
    });
  } catch (e) {
    console.error("OpenRouteService недоступний:", e);
    return fallback();
  }
}

/** Відстань між двома точками (маршрут вантажу) */
export async function distanceBetween(from: Point, to: Point): Promise<Distance> {
  const [d] = await distancesTo([from], to);
  return d;
}

/** Текст відстані для сайту: "12 км" або "≈ 12 км по прямій" */
export function formatDistance(km: number | null | undefined, isRoad: boolean) {
  if (km == null) return "невідомо";
  return isRoad ? `${km} км` : `≈ ${km} км по прямій`;
}
