// Обробка повідомлень і кнопок, які користувачі надсилають боту
import { prisma } from "./db";
import { consumeToken } from "./tokens";
import { createOffer } from "./offers";
import { findCargosForCarrier } from "./matching";
import { appUrl, ensureTelegramSchema, esc, sendMessage, tg } from "./telegram";

let cachedUsername: string | null = process.env.TELEGRAM_BOT_USERNAME?.replace(/^@/, "") || null;
export async function botUsername() {
  if (cachedUsername) return cachedUsername;
  const me = await tg("getMe", {});
  cachedUsername = me?.ok ? me.result.username : null;
  return cachedUsername;
}

const HELP = [
  "Команди:",
  "/online — я на лінії, надсилати вантажі",
  "/offline — пауза, не надсилати",
  "/stop — відключити бота від акаунта",
].join("\n");

async function userByChat(chatId: string) {
  const link = await prisma.telegramLink.findUnique({ where: { chatId } });
  if (!link) return null;
  return prisma.user.findUnique({
    where: { id: link.userId },
    select: { id: true, name: true, role: true, isBlocked: true, emailVerified: true },
  });
}

export async function handleUpdate(update: any) {
  await ensureTelegramSchema();
  if (update.callback_query) return handleCallback(update.callback_query);

  const msg = update.message;
  if (!msg?.chat || msg.chat.type !== "private" || typeof msg.text !== "string") return;
  const chatId = String(msg.chat.id);
  const text = msg.text.trim();

  // Прив'язка: /start <одноразовий токен з кабінету>
  if (text.startsWith("/start")) {
    const token = text.split(/\s+/)[1];
    if (!token) {
      const u = await userByChat(chatId);
      await sendMessage(
        chatId,
        u
          ? `Ви вже підключені як <b>${esc(u.name)}</b>.\n\n${HELP}`
          : `Вітаю! Це бот біржі <b>LOGISTICS AI</b>.\nЩоб отримувати вантажі і пропозиції, натисніть «Підключити Telegram» у кабінеті на сайті.`,
        u ? undefined : [[{ text: "Відкрити кабінет", url: `${appUrl()}/uk/dashboard` }]]
      );
      return;
    }
    const res = await consumeToken(token, "TELEGRAM_LINK");
    if ("error" in res) {
      await sendMessage(chatId, `❌ ${esc(res.error)}\nНатисніть «Підключити Telegram» у кабінеті ще раз.`);
      return;
    }
    const tgName = msg.from?.username ? `@${msg.from.username}` : [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(" ") || null;
    // Один чат — один акаунт, один акаунт — один чат: старі прив'язки прибираємо
    await prisma.telegramLink.deleteMany({ where: { OR: [{ chatId }, { userId: res.userId }] } });
    await prisma.telegramLink.create({ data: { userId: res.userId, chatId, name: tgName } });
    const u = await prisma.user.findUnique({ where: { id: res.userId }, select: { name: true, role: true } });
    await sendMessage(
      chatId,
      u.role === "CARRIER"
        ? `✅ Готово, <b>${esc(u.name)}</b>! Сюди приходитимуть підібрані для вас вантажі — їх можна брати однією кнопкою.\n\n${HELP}`
        : `✅ Готово, <b>${esc(u.name)}</b>! Сюди приходитимуть пропозиції перевізників на ваші вантажі.\n\n/stop — відключити бота`
    );
    return;
  }

  const u = await userByChat(chatId);
  if (!u) {
    await sendMessage(chatId, "Цей чат не підключено до акаунта. Натисніть «Підключити Telegram» у кабінеті на сайті.",
      [[{ text: "Відкрити кабінет", url: `${appUrl()}/uk/dashboard` }]]);
    return;
  }

  if (text === "/stop") {
    await prisma.telegramLink.deleteMany({ where: { userId: u.id } });
    await sendMessage(chatId, "Бота відключено. Підключити знову можна в кабінеті на сайті.");
    return;
  }

  if ((text === "/online" || text === "/offline") && u.role === "CARRIER") {
    const online = text === "/online";
    await prisma.user.update({ where: { id: u.id }, data: { isOnline: online } });
    if (!online) {
      await sendMessage(chatId, "⚪ Ви офлайн — нові вантажі не надходитимуть. /online — повернутися.");
      return;
    }
    const found = await findCargosForCarrier(u.id).catch(() => 0);
    await sendMessage(chatId, found ? `🟢 Ви онлайн. Знайшли вантажів: ${found} — надсилаю.` : "🟢 Ви онлайн. Щойно з'явиться підходящий вантаж — напишу.");
    return;
  }

  await sendMessage(chatId, HELP);
}

async function handleCallback(q: any) {
  const chatId = String(q.message?.chat?.id ?? q.from?.id);
  const answer = (text: string, alert = false) => tg("answerCallbackQuery", { callback_query_id: q.id, text, show_alert: alert });
  const data: string = q.data || "";

  if (!data.startsWith("t:")) return answer("Кнопка застаріла");
  const [, cargoId, vehicleId] = data.split(":");

  const u = await userByChat(chatId);
  if (!u || u.isBlocked) return answer("Чат не підключено до акаунта", true);
  if (u.role !== "CARRIER") return answer("Брати вантажі можуть лише перевізники", true);
  if (process.env.REQUIRE_EMAIL_VERIFICATION === "true" && !u.emailVerified) {
    return answer("Спершу підтвердіть email — посилання в листі від сайту", true);
  }

  const cargo = await prisma.cargo.findUnique({ where: { id: cargoId }, select: { priceOffered: true } });
  if (!cargo?.priceOffered) return answer("У вантажу немає ціни — запропонуйте свою на сайті", true);

  const res = await createOffer(u.id, { cargoId, vehicleId, price: cargo.priceOffered });
  if (!res.ok) return answer(res.error, true);

  await answer("Пропозицію надіслано замовнику ✅");
  // Замість кнопки — позначка, щоб не натиснути двічі
  if (q.message) {
    await tg("editMessageReplyMarkup", {
      chat_id: chatId,
      message_id: q.message.message_id,
      reply_markup: { inline_keyboard: [[{ text: "✅ Пропозицію надіслано — чекаємо замовника", url: `${appUrl()}/uk/dashboard/my-offers` }]] },
    });
  }
}
