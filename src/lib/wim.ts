// Вагові рамки WIM (зважування в русі) на маршруті.
// Джерело — офіційна мапа WIM Агентства відновлення (Google My Maps, KML). Сайт сам завантажує її
// раз на добу й зберігає в AppSetting; якщо джерело недоступне — працює з останньою збереженою копією.
import { prisma } from "./db";
import { ensureTelegramSchema } from "./telegram";

const KML_URL =
  process.env.WIM_KML_URL || "https://www.google.com/maps/d/u/0/kml?forcekml=1&mid=1DmgxS8tEUmC5TjBPX_XR4mMLPEVNHEo";
const KEY = "wim:sites";
const REFRESH_MS = 24 * 3600_000;
const NEAR_ROUTE_KM = 0.5; // рамка вважається на маршруті, якщо до лінії дороги не більше 500 м

export type WimSite = { lat: number; lng: number; name: string; group: string; info: string };

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<br\s*\/?>/gi, "; ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();

/** Розбір KML: точки (Placemark з Point) разом з назвою папки, у якій вони лежать */
export function parseWimKml(kml: string): WimSite[] {
  const sites: WimSite[] = [];
  // Папки (шари мапи) — напр. "Працюють", "Не працюють"
  const folders = kml.split(/<Folder>/i).slice(1);
  const chunks = folders.length ? folders : [kml];
  for (const chunk of chunks) {
    const group = folders.length ? decode((chunk.match(/<name>([\s\S]*?)<\/name>/i) || [])[1] || "") : "";
    for (const pm of chunk.split(/<Placemark[^>]*>/i).slice(1)) {
      const body = pm.split(/<\/Placemark>/i)[0];
      const coords = (body.match(/<Point>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/i) || [])[1];
      if (!coords) continue;
      const [lng, lat] = coords.trim().split(",").map(Number);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const name = decode((body.match(/<name>([\s\S]*?)<\/name>/i) || [])[1] || "WIM");
      const desc = decode((body.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || "");
      const data = [...body.matchAll(/<Data name="([^"]*)">\s*<value>([\s\S]*?)<\/value>/gi)]
        .map(([, k, v]) => `${decode(k)}: ${decode(v)}`)
        .filter((x) => !/:\s*$/.test(x))
        .join("; ");
      sites.push({ lat, lng, name: name.slice(0, 120), group: group.slice(0, 80), info: (data || desc).slice(0, 300) });
    }
  }
  return sites;
}

async function fetchKml(): Promise<WimSite[] | null> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 10000);
    const res = await fetch(KML_URL, { signal: ctrl.signal, cache: "no-store" }).finally(() => clearTimeout(t));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const sites = parseWimKml(text);
    if (!sites.length) throw new Error("у KML не знайдено точок");
    return sites;
  } catch (e) {
    console.error("WIM: мапа недоступна", e);
    import("./alerts").then((m) => m.alertOwner("Вагові рамки: не вдалося оновити мапу WIM", e)).catch(() => {});
    return null;
  }
}

let memo: { sites: WimSite[]; at: number } | null = null;

/** Список рамок (з кешу; раз на добу — оновлення з джерела) */
export async function getWimSites({ force = false } = {}): Promise<{ sites: WimSite[]; at: number }> {
  if (!force && memo && Date.now() - memo.at < REFRESH_MS) return memo;
  await ensureTelegramSchema();
  const row = await prisma.appSetting.findUnique({ where: { key: KEY } }).catch(() => null);
  let saved: { sites: WimSite[]; at: number } | null = null;
  if (row) {
    try {
      saved = JSON.parse(row.value);
    } catch {}
  }
  if (!force && saved && Date.now() - saved.at < REFRESH_MS) return (memo = saved);

  const fresh = await fetchKml();
  if (fresh) {
    const value = { sites: fresh, at: Date.now() };
    await prisma.appSetting
      .upsert({ where: { key: KEY }, create: { key: KEY, value: JSON.stringify(value) }, update: { value: JSON.stringify(value) } })
      .catch(() => {});
    return (memo = value);
  }
  // Джерело недоступне — остання збережена копія (навіть стара) або порожньо
  return (memo = saved || { sites: [], at: Date.now() });
}

/** Відстань від точки до відрізка, км (рівнопроміжна проєкція — для відстаней до кількох км точно) */
function pointSegKm(p: [number, number], a: [number, number], b: [number, number]) {
  const k = Math.cos((p[0] * Math.PI) / 180) * 111.32;
  const ax = (a[1] - p[1]) * k, ay = (a[0] - p[0]) * 110.57;
  const bx = (b[1] - p[1]) * k, by = (b[0] - p[0]) * 110.57;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
  const x = ax + t * dx, y = ay + t * dy;
  return Math.sqrt(x * x + y * y);
}

/** Рамки, що стоять на лінії маршруту [[lat, lng], ...] */
export function wimsOnLine(line: [number, number][], sites: WimSite[]): WimSite[] {
  if (line.length < 2 || !sites.length) return [];
  // Грубий відбір за рамкою маршруту, потім точна перевірка
  const lats = line.map((p) => p[0]), lngs = line.map((p) => p[1]);
  const pad = 0.05;
  const box = { n: Math.max(...lats) + pad, s: Math.min(...lats) - pad, e: Math.max(...lngs) + pad, w: Math.min(...lngs) - pad };
  return sites.filter((w) => {
    if (w.lat > box.n || w.lat < box.s || w.lng > box.e || w.lng < box.w) return false;
    for (let i = 1; i < line.length; i++) {
      if (pointSegKm([w.lat, w.lng], line[i - 1], line[i]) <= NEAR_ROUTE_KM) return true;
    }
    return false;
  });
}

/** Рамки на маршруті вантажу (за побудованою і закешованою лінією по дорогах) */
export async function wimsForCargo(cargo: { fromLat: number | null; fromLng: number | null; toLat: number | null; toLng: number | null }) {
  if (cargo.fromLat == null || cargo.toLat == null) return [];
  const { routeLine } = await import("./geo");
  const line = await routeLine({ lat: cargo.fromLat, lng: cargo.fromLng! }, { lat: cargo.toLat, lng: cargo.toLng! });
  if (!line) return [];
  return wimsOnLine(line, (await getWimSites()).sites);
}
