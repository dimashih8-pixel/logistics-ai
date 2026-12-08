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
