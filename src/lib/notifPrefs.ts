// Налаштування Telegram-сповіщень користувача (зберігаються в AppSetting, ключ notif:<userId>).
// Етапи рейсу, «Вас обрали», перевірка акаунта — приходять завжди: це важливо для угоди.
import { prisma } from "./db";
import { ensureTelegramSchema } from "./telegram";

export type NotifKind = "cargo" | "offer" | "price" | "system";

export type NotifPrefs = {
  cargo: boolean; // нові підібрані вантажі (перевізнику)
  offer: boolean; // нові пропозиції на мої вантажі (замовнику)
  price: boolean; // поради щодо ціни (замовнику)
  quiet: boolean; // тихі години: нові вантажі і поради не надсилаються
  quietFrom: number; // година початку, Київ
  quietTo: number; // година кінця, Київ
};

export const DEFAULT_PREFS: NotifPrefs = { cargo: true, offer: true, price: true, quiet: false, quietFrom: 22, quietTo: 7 };

const key = (userId: string) => `notif:${userId}`;

export async function getPrefs(userIds: string[]): Promise<Map<string, NotifPrefs>> {
  const out = new Map<string, NotifPrefs>();
  if (!userIds.length) return out;
  await ensureTelegramSchema();
  const rows = await prisma.appSetting.findMany({ where: { key: { in: userIds.map(key) } } });
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  for (const id of userIds) {
    let p = { ...DEFAULT_PREFS };
    try {
      const v = byKey.get(key(id));
      if (v) p = { ...p, ...JSON.parse(v) };
    } catch {}
    out.set(id, p);
  }
  return out;
}

export async function savePrefs(userId: string, p: Partial<NotifPrefs>) {
  await ensureTelegramSchema();
  const clean: NotifPrefs = {
    cargo: p.cargo !== false,
    offer: p.offer !== false,
    price: p.price !== false,
    quiet: p.quiet === true,
    quietFrom: Math.min(23, Math.max(0, Math.round(Number(p.quietFrom ?? 22)))),
    quietTo: Math.min(23, Math.max(0, Math.round(Number(p.quietTo ?? 7)))),
  };
  const value = JSON.stringify(clean);
  await prisma.appSetting.upsert({ where: { key: key(userId) }, create: { key: key(userId), value }, update: { value } });
  return clean;
}

/** Чи зараз тихі години (за Києвом) */
export function isQuietNow(p: NotifPrefs, now = new Date()) {
  if (!p.quiet || p.quietFrom === p.quietTo) return false;
  const h = Number(now.toLocaleString("en-US", { timeZone: "Europe/Kyiv", hour: "2-digit", hourCycle: "h23" }));
  return p.quietFrom < p.quietTo ? h >= p.quietFrom && h < p.quietTo : h >= p.quietFrom || h < p.quietTo;
}

/** Чи можна надіслати повідомлення цього типу зараз */
export function allowed(p: NotifPrefs, kind: NotifKind) {
  if (kind === "system") return true;
  if (!p[kind]) return false;
  // Нові вантажі і поради чекають ранку; пропозиції на свій вантаж — ні, вони термінові
  if ((kind === "cargo" || kind === "price") && isQuietNow(p)) return false;
  return true;
}
