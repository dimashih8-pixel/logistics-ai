/**
 * Перевірка повітряних тривог через alerts.in.ua — для заявок «Повітряна тривога / обстріл».
 * Потрібен токен: форма на alerts.in.ua/api-request → Vercel → Environment Variables → ALERTS_IN_UA_TOKEN.
 * Без токена перевірка просто не виконується (заявка працює як раніше).
 *
 * Ліміти сервісу: ~8–10 запитів/хв на загальні ендпоінти, 2 запити/хв на історію —
 * тому кешуємо відповіді в пам'яті.
 */

const BASE = "https://api.alerts.in.ua/v1";
export const alertsConfigured = () => Boolean(process.env.ALERTS_IN_UA_TOKEN);

// UID областей alerts.in.ua (для історії тривог)
const OBLAST_UID: Record<string, number> = {
  "Хмельницька область": 3, "Вінницька область": 4, "Рівненська область": 5, "Волинська область": 8,
  "Дніпропетровська область": 9, "Житомирська область": 10, "Закарпатська область": 11, "Запорізька область": 12,
  "Івано-Франківська область": 13, "Київська область": 14, "Кіровоградська область": 15, "Луганська область": 16,
  "Миколаївська область": 17, "Одеська область": 18, "Полтавська область": 19, "Сумська область": 20,
  "Тернопільська область": 21, "Харківська область": 22, "Херсонська область": 23, "Черкаська область": 24,
  "Чернігівська область": 25, "Чернівецька область": 26, "Львівська область": 27, "Донецька область": 28,
  "Автономна Республіка Крим": 29, "м. Севастополь": 30, "м. Київ": 31,
};

type Alert = {
  location_title: string;
  location_type: string;
  location_oblast: string;
  started_at: string;
  finished_at: string | null;
  alert_type: string;
};

const cache = new Map<string, { at: number; data: Alert[] }>();

async function get(path: string, ttlMs: number): Promise<Alert[] | null> {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < ttlMs) return hit.data;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(`${BASE}${path}`, {
      headers: { Authorization: `Bearer ${process.env.ALERTS_IN_UA_TOKEN}`, Accept: "application/json" },
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      console.error(`alerts.in.ua ${path}:`, res.status);
      return hit?.data ?? null;
    }
    const data = ((await res.json())?.alerts ?? []) as Alert[];
    cache.set(path, { at: Date.now(), data });
    return data;
  } catch (e) {
    console.error(`alerts.in.ua ${path} недоступний:`, e);
    return hit?.data ?? null;
  } finally {
    clearTimeout(t);
  }
}

const RELEVANT = new Set(["air_raid", "artillery_shelling", "urban_fights"]);
const hhmm = (d: Date) => d.toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Kyiv" });

/**
 * Чи була тривога в цих областях у вікні [since, now].
 * Повертає null, якщо перевірити не вдалося (немає токена / сервіс недоступний / області невідомі).
 */
export async function checkAlerts(oblasts: string[], since: Date): Promise<{ confirmed: boolean; details: string } | null> {
  if (!alertsConfigured()) return null;
  const list = [...new Set(oblasts.filter((o) => OBLAST_UID[o]))];
  if (list.length === 0) return null;

  const found: string[] = [];
  const overlaps = (a: Alert) => {
    const start = new Date(a.started_at).getTime();
    const end = a.finished_at ? new Date(a.finished_at).getTime() : Date.now();
    return RELEVANT.has(a.alert_type) && start <= Date.now() && end >= since.getTime();
  };
  const describe = (o: string, a: Alert) => {
    const kind = a.alert_type === "air_raid" ? "тривога" : a.alert_type === "artillery_shelling" ? "загроза обстрілу" : "вуличні бої";
    const where = a.location_type === "oblast" ? o : `${o}, ${a.location_title}`;
    return `${where}: ${kind} ${hhmm(new Date(a.started_at))}–${a.finished_at ? hhmm(new Date(a.finished_at)) : "триває"}`;
  };

  // 1) Активні зараз — один запит на всі області
  const active = await get("/alerts/active.json", 30_000);
  let anyChecked = active !== null;
  for (const o of list) {
    const a = active?.find((x) => x.location_oblast === o && overlaps(x));
    if (a) found.push(describe(o, a));
  }

  // 2) Нещодавно завершені — історія по області (обмежено 2 областями через ліміт сервісу)
  for (const o of list.filter((x) => !found.some((f) => f.startsWith(x))).slice(0, 2)) {
    const hist = await get(`/regions/${OBLAST_UID[o]}/alerts/month_ago.json`, 120_000);
    if (hist === null) continue;
    anyChecked = true;
    const recent = hist.filter(overlaps).sort((a, b) => b.started_at.localeCompare(a.started_at))[0];
    if (recent) found.push(describe(o, recent));
  }

  if (!anyChecked) return null;
  return found.length
    ? { confirmed: true, details: found.join("; ") }
    : { confirmed: false, details: `Тривог не знайдено: ${list.join(", ")} (з ${hhmm(since)})` };
}
