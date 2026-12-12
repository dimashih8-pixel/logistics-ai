// Сповіщення власнику в Telegram, коли на сервері щось зламалось.
// Чат для сповіщень вмикається командою боту: /alerts <TELEGRAM_WEBHOOK_SECRET>
import { prisma } from "./db";
import { ensureTelegramSchema, esc, sendMessage, telegramConfigured } from "./telegram";

const KEY = "alertsChatId";
let cachedChat: { id: string | null; at: number } | null = null;

export async function getAlertsChat() {
  if (cachedChat && Date.now() - cachedChat.at < 5 * 60_000) return cachedChat.id;
  await ensureTelegramSchema();
  const row = await prisma.appSetting.findUnique({ where: { key: KEY } });
  cachedChat = { id: row?.value ?? null, at: Date.now() };
  return cachedChat.id;
}

export async function setAlertsChat(chatId: string | null) {
  await ensureTelegramSchema();
  if (chatId) await prisma.appSetting.upsert({ where: { key: KEY }, create: { key: KEY, value: chatId }, update: { value: chatId } });
  else await prisma.appSetting.deleteMany({ where: { key: KEY } });
  cachedChat = { id: chatId, at: Date.now() };
}

// Та сама помилка — не частіше разу на 15 хв; загалом не більше 20 повідомлень на годину
const lastSent = new Map<string, number>();
let hourStart = 0;
let hourCount = 0;

export async function alertOwner(context: string, error: unknown) {
  try {
    if (!telegramConfigured()) return;
    const msg = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    const sig = `${context}|${msg.slice(0, 120)}`;
    const now = Date.now();
    if (now - (lastSent.get(sig) || 0) < 15 * 60_000) return;
    if (now - hourStart > 3600_000) {
      hourStart = now;
      hourCount = 0;
    }
    if (hourCount >= 20) return;

    const chat = await getAlertsChat();
    if (!chat) return;
    lastSent.set(sig, now);
    hourCount++;
    const time = new Date().toLocaleString("uk-UA", { timeZone: "Europe/Kyiv" });
    await sendMessage(chat, `🚨 <b>Помилка на сайті</b>\n${esc(context)}\n<code>${esc(msg.slice(0, 700))}</code>\n🕒 ${time}`);
  } catch (e) {
    console.error("alertOwner не спрацював:", e);
  }
}

// ── Ліміти безкоштовних сервісів ─────────────────────────────────────────────
// Власнику в Telegram: «закінчується» (лишилось мало) або «закінчився» (сервіс відмовив через ліміт).
// Те саме повідомлення — не частіше разу на 12 годин (позначка в AppSetting, бо пам'ять сервера скидається).

type LimitService = "gemini" | "brevo" | "ors";

const LIMIT_INFO: Record<LimitService, { name: string; what: string; effect: string; fix: string }> = {
  gemini: {
    name: "Gemini (ШІ)",
    what: "голосовий пошук у боті, розбір вантажів, ШІ-помічник",
    effect: "ШІ-функції тимчасово не відповідають, решта сайту працює",
    fix: "Ліміт денний — завтра відновиться сам. Перевірити: Google AI Studio → ваш проєкт → Usage. Щоб без лімітів — увімкнути оплату в Google AI Studio.",
  },
  brevo: {
    name: "Brevo (листи)",
    what: "листи з підтвердженням email і відновленням пароля",
    effect: "нові листи не доходять до користувачів",
    fix: "Безкоштовно 300 листів на день — завтра відновиться. Якщо таке часто — платний тариф Brevo.",
  },
  ors: {
    name: "OpenRouteService (відстані по дорогах)",
    what: "відстані й час у дорозі між містами, лінія маршруту",
    effect: "сайт рахує відстань по прямій — нічого не ламається, але цифри менш точні",
    fix: "Ліміт денний — завтра відновиться сам.",
  },
};

export async function limitAlert(service: LimitService, state: "low" | "out", detail?: string) {
  try {
    if (!telegramConfigured()) return;
    const chat = await getAlertsChat();
    if (!chat) return;
    const key = `limitAlert:${service}:${state}`;
    const row = await prisma.appSetting.findUnique({ where: { key } });
    if (row && Date.now() - Number(row.value) < 12 * 3600_000) return;
    await prisma.appSetting.upsert({ where: { key }, create: { key, value: String(Date.now()) }, update: { value: String(Date.now()) } });

    const i = LIMIT_INFO[service];
    const head = state === "low" ? `⚠️ <b>Закінчується ліміт: ${i.name}</b>` : `⛔ <b>Закінчився ліміт: ${i.name}</b>`;
    await sendMessage(
      chat,
      `${head}\nЩо це: ${i.what}.` +
        (state === "out" ? `\nЩо зараз: ${i.effect}.` : "") +
        (detail ? `\n${esc(detail)}` : "") +
        `\n\n${i.fix}`
    );
  } catch (e) {
    console.error("limitAlert не спрацював:", e);
  }
}

/** ORS віддає залишок денного ліміту в заголовках — попереджаємо, коли лишилось менше 10% */
export function checkOrsHeaders(res: Response) {
  const left = Number(res.headers.get("x-ratelimit-remaining"));
  const total = Number(res.headers.get("x-ratelimit-limit"));
  if (!Number.isFinite(left) || !Number.isFinite(total) || total <= 0) return;
  if (res.status === 429 || left <= 0) void limitAlert("ors", "out");
  else if (left / total < 0.1) void limitAlert("ors", "low", `Лишилось ${left} з ${total} запитів на сьогодні.`);
}
