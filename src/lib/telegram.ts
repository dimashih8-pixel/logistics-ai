// Telegram-бот: сповіщення перевізникам і замовникам.
// Налаштування (Vercel → Environment Variables):
//   TELEGRAM_BOT_TOKEN      — токен від @BotFather
//   TELEGRAM_WEBHOOK_SECRET — будь-який довгий випадковий рядок (захист адреси вебхука)
//   APP_URL                 — адреса сайту, напр. https://logistics-ai-w5md.vercel.app
// Після додавання змінних адміністратор один раз відкриває /api/telegram/setup.

import { prisma } from "./db";
import { bodyTypeLabel } from "./labels";
import { riskSet } from "./cargoRisk";

export const telegramConfigured = () => Boolean(process.env.TELEGRAM_BOT_TOKEN);

/**
 * Створює таблицю TelegramLink і тип токена TELEGRAM_LINK, якщо їх ще немає в базі.
 * Лише додавання (IF NOT EXISTS) — наявні дані не чіпаються. Виконується один раз на запуск сервера.
 */
let schemaReady: Promise<void> | null = null;
export function ensureTelegramSchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "TelegramLink" (
        "id" TEXT NOT NULL,
        "userId" TEXT NOT NULL,
        "chatId" TEXT NOT NULL,
        "name" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "TelegramLink_pkey" PRIMARY KEY ("id")
      )`);
      await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "TelegramLink_userId_key" ON "TelegramLink"("userId")`);
      await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "TelegramLink_chatId_key" ON "TelegramLink"("chatId")`);
      await prisma.$executeRawUnsafe(`ALTER TYPE "AuthTokenType" ADD VALUE IF NOT EXISTS 'TELEGRAM_LINK'`);
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "VerificationRequest" (
        "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "kind" TEXT NOT NULL, "code" TEXT NOT NULL, "legalName" TEXT NOT NULL,
        "comment" TEXT, "status" TEXT NOT NULL DEFAULT 'pending', "adminNote" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "VerificationRequest_pkey" PRIMARY KEY ("id"))`);
      await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "VerificationRequest_userId_key" ON "VerificationRequest"("userId")`);
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "AppSetting" ("key" TEXT NOT NULL, "value" TEXT NOT NULL, CONSTRAINT "AppSetting_pkey" PRIMARY KEY ("key"))`);
    })().catch((e) => {
      schemaReady = null; // наступного разу спробуємо знову
      throw e;
    });
  }
  return schemaReady;
}
export const appUrl = () => (process.env.APP_URL || "https://logistics-ai-w5md.vercel.app").replace(/\/$/, "");

type Button = { text: string; url?: string; callback_data?: string };

export async function tg(method: string, payload: Record<string, unknown>) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    if (!data?.ok) console.error(`Telegram ${method}:`, res.status, JSON.stringify(data)?.slice(0, 300));
    return data;
  } catch (e) {
    console.error(`Telegram ${method} недоступний:`, e);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const esc = (s: string | null | undefined) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function sendMessage(chatId: string, html: string, buttons?: Button[][]) {
  const res = await tg("sendMessage", {
    chat_id: chatId,
    text: html,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
  });
  // Користувач заблокував бота — відв'язуємо, щоб не писати в порожнечу
  if (res && !res.ok && res.error_code === 403) {
    await prisma.telegramLink.deleteMany({ where: { chatId } }).catch(() => {});
  }
  return res;
}

/** Повідомлення одному користувачу сайту, якщо він підключив Telegram */
export async function notifyUser(userId: string, html: string, buttons?: Button[][], kind: "cargo" | "offer" | "price" | "system" = "system") {
  if (!telegramConfigured()) return;
  await ensureTelegramSchema();
  const link = await prisma.telegramLink.findUnique({ where: { userId } });
  if (!link) return;
  if (kind !== "system") {
    // Користувач міг вимкнути цей тип сповіщень або увімкнути тихі години
    const { getPrefs, allowed } = await import("./notifPrefs");
    const prefs = (await getPrefs([userId])).get(userId)!;
    if (!allowed(prefs, kind)) return;
  }
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { isBlocked: true } });
  if (!u || u.isBlocked) return;
  await sendMessage(link.chatId, html, buttons);
}

/**
 * Репутація замовника одним рядком для картки вантажу — водій бачить, з ким має справу, ще до «Взяти».
 * Лише реальні дані: відгуки, завершені рейси, підтверджені адміністратором скарги.
 */
async function customerReputation(ids: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (!ids.length) return result;
  const [users, done, complaints] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, rating: true, ratingCount: true, isVerified: true } }),
    prisma.order.groupBy({ by: ["customerId"], where: { customerId: { in: ids }, status: "COMPLETED" }, _count: { _all: true } }),
    prisma.complaint.groupBy({ by: ["targetUserId"], where: { targetUserId: { in: ids }, status: "CONFIRMED" }, _count: { _all: true } }),
  ]);
  const doneOf = new Map(done.map((d) => [d.customerId, d._count._all]));
  const badOf = new Map(complaints.map((c) => [c.targetUserId, c._count._all]));
  for (const u of users) {
    const trips = doneOf.get(u.id) || 0;
    const parts = [
      u.ratingCount
        ? `⭐ ${u.rating.toLocaleString("uk-UA", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} (відгуків: ${u.ratingCount})`
        : "новий, відгуків ще немає",
      trips ? `рейсів: ${trips}` : "",
      u.isVerified ? "✔️ перевірений" : "",
    ].filter(Boolean);
    const bad = badOf.get(u.id);
    result.set(u.id, `👤 Замовник: ${parts.join(" · ")}${bad ? `\n⚠️ <b>Підтверджених скарг: ${bad}</b>` : ""}`);
  }
  return result;
}

const money = (n: number | null | undefined) => (n ? `${n.toLocaleString("uk-UA")} грн` : "ціна договірна");
const dateUa = (d: Date) => d.toLocaleDateString("uk-UA", { day: "2-digit", month: "2-digit", timeZone: "Europe/Kyiv" });

/**
 * Нові підібрані вантажі -> перевізникам у Telegram, з кнопкою "Взяти".
 * Викликається після створення CargoNotification диспетчером. Помилки не ламають диспетчер.
 */
export async function telegramNewCargos(
  items: { cargoId: string; carrierId: string; vehicleId: string | null; distanceKm: number | null }[]
) {
  if (!telegramConfigured() || items.length === 0) return;
  try {
    await ensureTelegramSchema();
    const carrierIds = [...new Set(items.map((i) => i.carrierId))];
    const [links, blocked, cargos] = await Promise.all([
      prisma.telegramLink.findMany({ where: { userId: { in: carrierIds } } }),
      prisma.user.findMany({ where: { id: { in: carrierIds }, isBlocked: true }, select: { id: true } }),
      prisma.cargo.findMany({
        where: { id: { in: [...new Set(items.map((i) => i.cargoId))] } },
        select: {
          id: true, fromCity: true, toCity: true, title: true, weightKg: true, bodyType: true,
          priceOffered: true, distanceKm: true, loadingDate: true, pallets: true,
          fromLat: true, fromLng: true, toLat: true, toLng: true, customerId: true,
        },
      }),
    ]);
    const risky = await riskSet(cargos.map((c) => c.id));
    const repOf = await customerReputation([...new Set(cargos.map((c) => c.customerId))]).catch(() => new Map<string, string>());
    const isBlocked = new Set(blocked.map((b) => b.id));
    // Налаштування сповіщень: вимкнені нові вантажі або тихі години — не надсилаємо (на сайті вантаж усе одно видно)
    const { getPrefs, allowed } = await import("./notifPrefs");
    const prefs = await getPrefs(links.map((l) => l.userId));
    const chatOf = new Map(
      links.filter((l) => !isBlocked.has(l.userId) && allowed(prefs.get(l.userId)!, "cargo")).map((l) => [l.userId, l.chatId])
    );
    const cargoOf = new Map(cargos.map((c) => [c.id, c]));

    // Вагові рамки на маршруті — по одному разу на вантаж (лінія маршруту кешується)
    const { wimsForCargo } = await import("./wim");
    const wimCount = new Map<string, number>();
    await Promise.allSettled(
      cargos.map(async (c) => wimCount.set(c.id, (await wimsForCargo(c)).length))
    );

    await Promise.allSettled(
      items.map(async (it) => {
        const chat = chatOf.get(it.carrierId);
        const c = cargoOf.get(it.cargoId);
        if (!chat || !c) return;
        const lines = [
          `🚚 <b>Новий вантаж для вас</b>`,
          `<b>${esc(c.fromCity)} → ${esc(c.toCity)}</b>${c.distanceKm ? ` · ${c.distanceKm} км` : ""}`,
          `📦 ${esc(c.title)}`,
          `⚖️ ${(c.weightKg / 1000).toLocaleString("uk-UA")} т · ${esc(bodyTypeLabel(c.bodyType))}${c.pallets ? ` · ${c.pallets} пал.` : ""}`,
          `📅 Завантаження ${dateUa(c.loadingDate)}`,
          `💰 <b>${money(c.priceOffered)}</b>`,
          repOf.get(c.customerId) || "",
          risky.has(c.id) ? `⚠️ <b>Зона ризику</b> — маршрут через зону бойових дій` : "",
          it.distanceKm != null ? `📍 До завантаження ≈ ${Math.round(it.distanceKm)} км` : "",
          wimCount.get(c.id) ? `⚖️ На маршруті вагових рамок (WIM): ${wimCount.get(c.id)}` : "",
        ].filter(Boolean);
        const buttons: Button[][] = [];
        if (c.priceOffered && it.vehicleId) {
          buttons.push([{ text: `✅ Взяти за ${money(c.priceOffered)}`, callback_data: `t:${c.id}:${it.vehicleId}` }]);
        }
        buttons.push([{ text: "🔗 Відкрити / своя ціна", url: `${appUrl()}/uk/dashboard/search-cargo` }]);
        await sendMessage(chat, lines.join("\n"), buttons);
      })
    );
  } catch (e) {
    console.error("Telegram: розсилка вантажів не вдалася", e);
  }
}
