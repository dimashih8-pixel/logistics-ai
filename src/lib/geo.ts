import { prisma } from "./db";

/**
 * Геодані для AI-диспетчера.
 *
 * Геокодування: OpenRouteService Geocoding (той самий ключ ORS_API_KEY), запасний —
 * OpenStreetMap Nominatim. Усі результати кешуємо в таблиці GeoCache — кожне місто чи
 * адреса запитується лише один раз.
 *
 * Дорожні відстані: OpenRouteService (безкоштовний тариф, потрібен ключ ORS_API_KEY).
 * Якщо ключа немає або сервіс не відповів — рахуємо по прямій і чесно позначаємо це
 * (isRoad: false), щоб на сайті не видавати пряму відстань за дорожню.
 */

export type Point = { lat: number; lng: number };
export type Distance = { km: number; hours: number | null; isRoad: boolean };

const TIMEOUT_MS = 4000;

// OpenRouteService переїхав: api.openrouteservice.org вимкнено (410 "Deprecated HeiGIT API URL"),
// новий адрес — api.heigit.org/openrouteservice. Можна перевизначити змінною ORS_BASE_URL.
const ORS_BASE = (process.env.ORS_BASE_URL || "https://api.heigit.org/openrouteservice").replace(/\/$/, "");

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

export type GeocodeResult = { point: Point | null; error: string | null };

// Межі України (з запасом) — відкидаємо випадкові збіги за кордоном
const inUkraine = (p: Point) => p.lat > 44 && p.lat < 52.5 && p.lng > 22 && p.lng < 40.5;

/** OpenRouteService Geocoding (той самий ключ ORS_API_KEY). З хмарних серверів працює надійно. */
async function geocodeORS(query: string): Promise<GeocodeResult & { label?: string }> {
  const apiKey = process.env.ORS_API_KEY;
  if (!apiKey) return { point: null, error: "немає ключа ORS_API_KEY" };
  const url =
    `${ORS_BASE}/geocode/search?size=1&boundary.country=UA&lang=uk&api_key=` +
    encodeURIComponent(apiKey) +
    "&text=" +
    encodeURIComponent(query);
  const res = await fetchWithTimeout(url, { headers: { Accept: "application/json" } });
  import("./alerts").then((m) => m.checkOrsHeaders(res)).catch(() => {});
  if (!res.ok) return { point: null, error: `OpenRouteService відповів ${res.status}` };
  const data = await res.json();
  const f = data?.features?.[0];
  const coords = f?.geometry?.coordinates;
  if (!Array.isArray(coords)) return { point: null, error: "OpenRouteService: місце не знайдено" };
  const point = { lat: Number(coords[1]), lng: Number(coords[0]) };
  if (!inUkraine(point)) return { point: null, error: "OpenRouteService: знайдено не в Україні" };
  return { point, error: null, label: f?.properties?.label };
}

/** OpenStreetMap Nominatim — запасний варіант (може блокувати хмарні сервери) */
async function geocodeOSM(query: string): Promise<GeocodeResult & { label?: string }> {
  const url =
    "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=ua&accept-language=uk&q=" +
    encodeURIComponent(query);
  const contact = process.env.GEOCODER_EMAIL ? ` (${process.env.GEOCODER_EMAIL})` : "";
  const res = await fetchWithTimeout(url, {
    headers: { "User-Agent": `Hauvix/1.0 (hauvix on Vercel)${contact}`, Referer: "https://logistics-ai.vercel.app" },
  });
  if (!res.ok) return { point: null, error: `OpenStreetMap відповів ${res.status}` };
  const data = await res.json();
  const hit = Array.isArray(data) ? data[0] : null;
  if (!hit) return { point: null, error: "OpenStreetMap: місце не знайдено" };
  const point = { lat: Number(hit.lat), lng: Number(hit.lon) };
  if (!Number.isFinite(point.lat) || !inUkraine(point)) return { point: null, error: "OpenStreetMap: некоректні координати" };
  return { point, error: null, label: hit.display_name };
}

/**
 * Координати міста, села чи адреси в Україні + причина, якщо не вийшло.
 * Порядок: кеш у базі -> OpenRouteService (якщо є ключ) -> OpenStreetMap.
 */
export async function geocodeDetailed(query: string): Promise<GeocodeResult> {
  const key = normalize(query);
  if (key.length < 2) return { point: null, error: "занадто коротка назва" };

  const cached = await prisma.geoCache.findUnique({ where: { query: key } });
  if (cached) return { point: { lat: cached.lat, lng: cached.lng }, error: null };

  const errors: string[] = [];
  for (const provider of [geocodeORS, geocodeOSM]) {
    try {
      const r = await provider(query);
      if (r.point) {
        await prisma.geoCache
          .create({ data: { query: key, lat: r.point.lat, lng: r.point.lng, label: r.label ?? null } })
          .catch(() => {}); // паралельний запит міг уже записати — не страшно
        return { point: r.point, error: null };
      }
      if (r.error) errors.push(r.error);
    } catch (e: any) {
      errors.push(e?.name === "AbortError" ? "сервіс не відповів вчасно" : String(e?.message ?? e));
    }
  }
  const error = errors.join("; ");
  console.error("Геокодування не вдалося:", query, error);
  return { point: null, error };
}

/** Координати або null (коли причина не потрібна) */
export async function geocode(query: string): Promise<Point | null> {
  return (await geocodeDetailed(query)).point;
}

/**
 * Назва населеного пункту за координатами (для GPS водія).
 * Кешуємо з округленням ~1 км, щоб не питати сервіс при кожному оновленні.
 */
export async function reverseGeocode(p: Point): Promise<string | null> {
  const key = `rev:${p.lat.toFixed(2)},${p.lng.toFixed(2)}`;
  const cached = await prisma.geoCache.findUnique({ where: { query: key } });
  if (cached) return cached.label;

  let name: string | null = null;
  try {
    const apiKey = process.env.ORS_API_KEY;
    if (apiKey) {
      const url =
        `${ORS_BASE}/geocode/reverse?size=1&lang=uk&layers=locality,localadmin,county` +
        `&point.lat=${p.lat}&point.lon=${p.lng}&api_key=${encodeURIComponent(apiKey)}`;
      const res = await fetchWithTimeout(url, { headers: { Accept: "application/json" } });
      if (res.ok) {
        const props = (await res.json())?.features?.[0]?.properties;
        name = props?.locality || props?.localadmin || props?.name || null;
      }
    }
    if (!name) {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=uk&lat=${p.lat}&lon=${p.lng}`;
      const res = await fetchWithTimeout(url, { headers: { "User-Agent": "Hauvix/1.0 (hauvix on Vercel)" } });
      if (res.ok) {
        const a = (await res.json())?.address;
        name = a?.city || a?.town || a?.village || a?.municipality || a?.county || null;
      }
    }
  } catch (e) {
    console.error("Зворотне геокодування не вдалося:", e);
  }

  if (name) {
    await prisma.geoCache.create({ data: { query: key, lat: p.lat, lng: p.lng, label: name } }).catch(() => {});
  }
  return name;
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
    const res = await fetchWithTimeout(`${ORS_BASE}/v2/matrix/driving-hgv`, {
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
    import("./alerts").then((m) => m.checkOrsHeaders(res)).catch(() => {});
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error("OpenRouteService:", res.status, body);
      // Відстані тихо перейшли б на "по прямій" — краще одразу знати
      import("./alerts").then((m) => m.alertOwner("Відстані ORS не працюють", new Error(`${res.status} ${body.slice(0, 200)}`))).catch(() => {});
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

/**
 * Українська назва населеного пункту в точці — лише місто/смт/село, без областей і районів.
 * Для приведення "харьков" -> "Харків". null, якщо сервіс не знає точно.
 */
export async function cityNameUk(p: Point): Promise<string | null> {
  const key = `city:${p.lat.toFixed(3)},${p.lng.toFixed(3)}`;
  const cached = await prisma.geoCache.findUnique({ where: { query: key } });
  if (cached) return cached.label;

  let name: string | null = null;
  try {
    const apiKey = process.env.ORS_API_KEY;
    if (apiKey) {
      const url =
        `${ORS_BASE}/geocode/reverse?size=1&lang=uk&layers=locality` +
        `&point.lat=${p.lat}&point.lon=${p.lng}&api_key=${encodeURIComponent(apiKey)}`;
      const res = await fetchWithTimeout(url, { headers: { Accept: "application/json" } });
      if (res.ok) name = (await res.json())?.features?.[0]?.properties?.locality || null;
    }
    if (!name) {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&accept-language=uk&lat=${p.lat}&lon=${p.lng}`;
      const res = await fetchWithTimeout(url, { headers: { "User-Agent": "Hauvix/1.0 (hauvix on Vercel)" } });
      if (res.ok) {
        const a = (await res.json())?.address;
        name = a?.city || a?.town || a?.village || a?.hamlet || null;
      }
    }
  } catch (e) {
    console.error("Назва міста не визначена:", e);
    return null; // не кешуємо збій
  }
  // Лише кирилиця/дефіс/пробіл/апостроф — щоб не підставити латиницю чи сміття
  if (name && !/^[А-ЯҐЄІЇа-яґєії' ’\-]{2,60}$/.test(name)) name = null;
  if (name) await prisma.geoCache.create({ data: { query: key, lat: p.lat, lng: p.lng, label: name } }).catch(() => {});
  return name;
}

/** Мінімальне прибирання: зайві пробіли і велика літера ("полтава" -> "Полтава") */
export const tidyCity = (s: string) => {
  const t = s.trim().replace(/\s+/g, " ");
  return t ? t[0].toLocaleUpperCase("uk") + t.slice(1) : t;
};

/**
 * Область за координатами (для перевірки повітряних тривог), напр. «Полтавська область» або «м. Київ».
 * Кешуємо з округленням ~1 км.
 */
export async function oblastOf(p: Point): Promise<string | null> {
  const key = `obl:${p.lat.toFixed(2)},${p.lng.toFixed(2)}`;
  const cached = await prisma.geoCache.findUnique({ where: { query: key } }).catch(() => null);
  if (cached) return cached.label;

  let name: string | null = null;
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=5&accept-language=uk&lat=${p.lat}&lon=${p.lng}`;
    const email = process.env.GEOCODER_EMAIL ? ` (${process.env.GEOCODER_EMAIL})` : "";
    const res = await fetchWithTimeout(url, { headers: { "User-Agent": `Hauvix/1.0 (hauvix on Vercel)${email}` } });
    if (res.ok) {
      const a = (await res.json())?.address;
      const state: string | undefined = a?.state || a?.region;
      if (state) name = /^Київ$/i.test(state.trim()) ? "м. Київ" : state.trim();
    }
  } catch (e) {
    console.error("Область за координатами не визначена:", e);
  }
  if (name) await prisma.geoCache.create({ data: { query: key, lat: p.lat, lng: p.lng, label: name } }).catch(() => {});
  return name;
}

/**
 * Лінія маршруту по дорогах для карти: [[lat, lng], ...] (до ~300 точок).
 * Кешується в GeoCache. null — сервіс маршрутів недоступний (тоді на карті пряма лінія).
 */
export async function routeLine(from: Point, to: Point): Promise<[number, number][] | null> {
  const r3 = (n: number) => n.toFixed(3);
  const key = `route:${r3(from.lat)},${r3(from.lng)}-${r3(to.lat)},${r3(to.lng)}`;
  const cached = await prisma.geoCache.findUnique({ where: { query: key } }).catch(() => null);
  if (cached?.label) {
    try {
      return JSON.parse(cached.label);
    } catch {}
  }
  const apiKey = process.env.ORS_API_KEY;
  if (!apiKey) return null;
  try {
    // Той самий спосіб запиту, що й для відстаней (POST + Authorization), відповідь — JSON
    // із закодованою лінією (encoded polyline). Спершу для вантажівки, якщо не вийшло — легковий.
    let coords: [number, number][] = [];
    const errors: string[] = [];
    for (const profile of ["driving-hgv", "driving-car"]) {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 8000);
      try {
        const res = await fetch(`${ORS_BASE}/v2/directions/${profile}`, {
          method: "POST",
          headers: { Authorization: apiKey, "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ coordinates: [[from.lng, from.lat], [to.lng, to.lat]], instructions: false }),
          signal: ctrl.signal,
          cache: "no-store",
        });
        import("./alerts").then((m) => m.checkOrsHeaders(res)).catch(() => {});
        if (res.ok) {
          const geometry = (await res.json())?.routes?.[0]?.geometry;
          if (typeof geometry === "string") coords = decodePolyline(geometry).map(([lat, lng]) => [lng, lat]);
          if (coords.length >= 2) break;
          errors.push(`${profile}: порожня лінія`);
        } else {
          errors.push(`${profile}: ${res.status} ${(await res.text().catch(() => "")).slice(0, 150)}`);
        }
      } catch (e) {
        errors.push(`${profile}: ${String(e).slice(0, 100)}`);
      } finally {
        clearTimeout(t);
      }
    }
    if (coords.length < 2) {
      console.error("ORS маршрут:", errors);
      import("./alerts").then((m) => m.alertOwner("Карта: маршрут ORS не побудовано", new Error(errors.join(" | ")))).catch(() => {});
      return null;
    }
    // Проріджуємо до ~300 точок і округлюємо — для карти цього досить
    const step = Math.max(1, Math.ceil(coords.length / 300));
    const line: [number, number][] = coords
      .filter((_, i) => i % step === 0 || i === coords.length - 1)
      .map(([lng, lat]) => [Math.round(lat * 1e4) / 1e4, Math.round(lng * 1e4) / 1e4]);
    await prisma.geoCache
      .create({ data: { query: key, lat: from.lat, lng: from.lng, label: JSON.stringify(line) } })
      .catch(() => {});
    return line;
  } catch (e) {
    console.error("ORS маршрут недоступний:", e);
    return null;
  }
}

/** Розкодовує encoded polyline (точність 5) у [[lat, lng], ...] */
function decodePolyline(str: string): [number, number][] {
  const out: [number, number][] = [];
  let i = 0, lat = 0, lng = 0;
  while (i < str.length) {
    for (const which of [0, 1]) {
      let shift = 0, result = 0, b: number;
      do {
        b = str.charCodeAt(i++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20 && i < str.length);
      const d = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += d;
      else lng += d;
    }
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}
