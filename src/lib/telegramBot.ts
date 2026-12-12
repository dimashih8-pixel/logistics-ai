// Обробка повідомлень і кнопок, які користувачі надсилають боту
import { prisma } from "./db";
import { consumeToken } from "./tokens";
import { createOffer } from "./offers";
import { findCargosForCarrier } from "./matching";
import { appUrl, ensureTelegramSchema, esc, sendMessage, tg } from "./telegram";
import { aiConfigured, parseDriverRequest, AiError } from "./ai";
import { driverSearch } from "./driverSearch";
import { setAlertsChat } from "./alerts";
import { updateCargoPrice } from "./priceHint";
import { customerCargoMessage, customerDraftButton } from "./customerBot";
import { changeOrderStatus, markUnloaded, respondOrder } from "./orderFlow";
import { notifyOrderEvent } from "./orderTelegram";
import { suggestBackhaul } from "./driverSearch";
import { translateStatus } from "./orderStatus";
import { leaveReview, stars } from "./reviews";
import { handleLocationMessage } from "./telegramLocation";

let cachedUsername: string | null = process.env.TELEGRAM_BOT_USERNAME?.replace(/^@/, "") || null;
export async function botUsername() {
  if (cachedUsername) return cachedUsername;
  const me = await tg("getMe", {});
  cachedUsername = me?.ok ? me.result.username : null;
  return cachedUsername;
}

const HELP = [
  "🔎 Напишіть або скажіть голосом, де ви і яка машина, — я підберу вантажі.",
  "Наприклад: <i>я в Полтаві, тент 20 т, вільний завтра, в бік Києва</i>",
  "",
  "📍 У рейсі увімкніть трансляцію геопозиції (📎 → Геопозиція → Транслювати) — замовник бачитиме машину, а я нагадаю відпочити, якщо довго за кермом.",
  "",
  "Команди:",
  "/online — я на лінії, надсилати вантажі",
  "/offline — пауза, не надсилати",
  "/stop — відключити бота від акаунта",
  "/help — допомога і підтримка",
].join("\n");

const SUPPORT_EMAIL = "dimashih8@gmail.com";
const helpButtons = () => [
  [{ text: "📖 Як це працює", url: `${appUrl()}/uk/how-it-works` }],
  [{ text: "✉️ Написати в підтримку", url: `${appUrl()}/uk/support` }],
];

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

  // Геопозиція: разова точка або трансляція (оновлення трансляції приходять як edited_message)
  const locMsg = update.message?.location ? update.message : update.edited_message?.location ? update.edited_message : null;
  if (locMsg?.chat?.type === "private") {
    return handleLocationMessage(String(locMsg.chat.id), locMsg, locMsg === update.edited_message);
  }

  const msg = update.message;
  if (!msg?.chat || msg.chat.type !== "private") return;
  const chatId = String(msg.chat.id);
  const voice = msg.voice || msg.audio;
  if (typeof msg.text !== "string" && !voice) return;
  const text = (msg.text || "").trim();

  // Прив'язка: /start <одноразовий токен з кабінету>
  if (text.startsWith("/start")) {
    const token = text.split(/\s+/)[1];
    if (!token) {
      const u = await userByChat(chatId);
      await sendMessage(
        chatId,
        u
          ? `Ви вже підключені як <b>${esc(u.name)}</b>.\n\n${HELP}`
          : `Вітаю! Це бот біржі <b>HAUVIX</b>.\nЩоб отримувати вантажі і пропозиції, натисніть «Підключити Telegram» у кабінеті на сайті.`,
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
        : `✅ Готово, <b>${esc(u.name)}</b>! Сюди приходитимуть пропозиції перевізників на ваші вантажі.\n\n${CUSTOMER_HELP}`
    );
    return;
  }

  // Власник вмикає сюди сповіщення про помилки сайту: /alerts <TELEGRAM_WEBHOOK_SECRET>
  if (text.startsWith("/alerts")) {
    const arg = text.split(/\s+/)[1] || "";
    const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (!secret || (arg !== secret && arg !== "off")) {
      await sendMessage(chatId, "Невідома команда. /help — допомога.");
      return;
    }
    if (arg === "off") {
      const u0 = await userByChat(chatId);
      if (!u0 || u0.role !== "ADMIN") {
        // Вимкнути може лише той самий чат, що увімкнув, або адмін
        const { getAlertsChat } = await import("./alerts");
        if ((await getAlertsChat()) !== chatId) {
          await sendMessage(chatId, "Невідома команда. /help — допомога.");
          return;
        }
      }
      await setAlertsChat(null);
      await sendMessage(chatId, "🔕 Сповіщення про помилки вимкнено.");
      return;
    }
    await setAlertsChat(chatId);
    await sendMessage(chatId, "🚨 Готово! Сюди приходитимуть повідомлення, якщо на сайті чи в боті станеться помилка.\nВимкнути: /alerts off");
    return;
  }

  if (text === "/help") {
    const u0 = await userByChat(chatId);
    await sendMessage(
      chatId,
      `${u0 ? HELP : "Щоб користуватися ботом, зареєструйтесь на сайті й натисніть «Підключити Telegram» у кабінеті."}\n\n❓ Щось не працює? Напишіть нам: ${SUPPORT_EMAIL} — опишіть, що сталося, і ваш email на сайті.`,
      helpButtons()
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

  // Водій пише або каже, де він і яка машина — ШІ шукає вантажі
  if (u.role === "CARRIER" && aiConfigured() && (voice || (text && !text.startsWith("/")))) {
    if (u.isBlocked) return;
    await tg("sendChatAction", { chat_id: chatId, action: "typing" });
    try {
      let req;
      if (voice) {
        if ((voice.duration ?? 0) > 60) {
          await sendMessage(chatId, "🎙 Голосове задовге — скажіть коротко, до хвилини: де ви, яка машина, коли вільні.");
          return;
        }
        const audio = await downloadFile(voice.file_id);
        if (!audio) {
          await sendMessage(chatId, "Не вдалося отримати голосове. Спробуйте ще раз або напишіть текстом.");
          return;
        }
        req = await parseDriverRequest({ audioBase64: audio, mime: voice.mime_type || "audio/ogg" });
      } else {
        req = await parseDriverRequest({ text });
      }
      if (req.notAboutCargo || (!req.city && !req.bodyType && !req.capacityKg && !req.date && !req.toCity)) {
        await sendMessage(chatId, (req.transcript ? `🎙 «${esc(req.transcript)}»\n\n` : "") + HELP);
        return;
      }
      if (req.transcript) await sendMessage(chatId, `🎙 Почув: «${esc(req.transcript)}»`);
      await driverSearch(u.id, chatId, req);
    } catch (e) {
      console.error("ШІ для водія:", e);
      await sendMessage(chatId, e instanceof AiError ? `⚠️ ${esc(e.userMessage)}` : "⚠️ Щось пішло не так. Спробуйте ще раз за хвилину.");
    }
    return;
  }

  // Замовник пише або каже вантаж — ШІ готує чернетку, публікація кнопкою
  if (u.role === "CUSTOMER" && aiConfigured() && (voice || (text && !text.startsWith("/")))) {
    if (u.isBlocked) return;
    await tg("sendChatAction", { chat_id: chatId, action: "typing" });
    try {
      if (voice) {
        if ((voice.duration ?? 0) > 90) {
          await sendMessage(chatId, "🎙 Голосове задовге — скажіть коротко, до півтори хвилини.");
          return;
        }
        const audio = await downloadFile(voice.file_id);
        if (!audio) {
          await sendMessage(chatId, "Не вдалося отримати голосове. Спробуйте ще раз або напишіть текстом.");
          return;
        }
        await customerCargoMessage(u, chatId, { audioBase64: audio, mime: voice.mime_type || "audio/ogg" });
      } else {
        await customerCargoMessage(u, chatId, { text });
      }
    } catch (e) {
      console.error("ШІ для замовника:", e);
      await sendMessage(chatId, e instanceof AiError ? `⚠️ ${esc(e.userMessage)}` : "⚠️ Щось пішло не так. Спробуйте ще раз за хвилину.");
    }
    return;
  }

  await sendMessage(chatId, u.role === "CUSTOMER" ? CUSTOMER_HELP : HELP);
}

const CUSTOMER_HELP = [
  "📦 Щоб розмістити вантаж, напишіть або скажіть голосом, наприклад:",
  "<i>Полтава — Харків, завтра, 5 т ТНП на палетах, тент, 12 000 грн</i>",
  "",
  "Сюди ж приходять пропозиції перевізників і етапи рейсу.",
  "/stop — відключити бота, /help — допомога",
].join("\n");

/** Завантажує файл (голосове) з Telegram і повертає base64 */
async function downloadFile(fileId: string): Promise<string | null> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const info = await tg("getFile", { file_id: fileId });
  const path = info?.ok ? info.result.file_path : null;
  if (!token || !path) return null;
  try {
    const res = await fetch(`https://api.telegram.org/file/bot${token}/${path}`);
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 5 * 1024 * 1024) return null;
    return buf.toString("base64");
  } catch (e) {
    console.error("Telegram getFile:", e);
    return null;
  }
}

async function handleCallback(q: any) {
  const chatId = String(q.message?.chat?.id ?? q.from?.id);
  const answer = (text: string, alert = false) => tg("answerCallbackQuery", { callback_query_id: q.id, text, show_alert: alert });
  const data: string = q.data || "";

  if (data.startsWith("o:")) return handleOrderButton(q, chatId, data, answer);
  if (data.startsWith("c:")) {
    // Чернетка вантажу замовника: c:pub / c:del
    const u = await userByChat(chatId);
    if (!u || u.isBlocked) return answer("Чат не підключено до акаунта", true);
    if (u.role !== "CUSTOMER") return answer("Розміщувати вантажі можуть лише замовники", true);
    const r = await customerDraftButton(u, chatId, data.slice(2));
    await answer(r.text, !r.ok);
    if (r.ok && q.message) {
      await tg("editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: q.message.message_id,
        reply_markup: { inline_keyboard: [[{ text: `✓ ${r.text}`, callback_data: "noop" }]] },
      });
    }
    return;
  }
  if (data === "noop") return answer("");
  if (data.startsWith("r:")) {
    // Оцінка іншої сторони після завершеного рейсу: r:<orderId>:<1..5>
    const [, orderId, n] = data.split(":");
    const u = await userByChat(chatId);
    if (!u || u.isBlocked) return answer("Чат не підключено до акаунта", true);
    const rating = Number(n);
    const r = await leaveReview(u.id, orderId, rating);
    if (!r.ok) return answer(r.error || "Не вдалося", true);
    await answer("Дякуємо за оцінку! ⭐");
    if (q.message) {
      await tg("editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: q.message.message_id,
        reply_markup: { inline_keyboard: [[{ text: `✓ Ваша оцінка: ${stars(rating)}`, url: `${appUrl()}/uk/dashboard/my-orders/${orderId}` }]] },
      });
    }
    return;
  }
  if (data.startsWith("p:")) {
    // Замовник піднімає ціну вантажу кнопкою з підказки
    const [, cargoId, priceStr] = data.split(":");
    const u = await userByChat(chatId);
    if (!u || u.isBlocked) return answer("Чат не підключено до акаунта", true);
    const r = await updateCargoPrice(u.id, cargoId, Number(priceStr));
    if (!r.ok) return answer(r.error || "Не вдалося", true);
    await answer("Ціну оновлено ✅");
    if (q.message) {
      await tg("editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: q.message.message_id,
        reply_markup: { inline_keyboard: [[{ text: `✓ Ціна ${Number(priceStr).toLocaleString("uk-UA")} грн — вантаж розіслано знову`, url: `${appUrl()}/uk/dashboard/my-cargos/${cargoId}` }]] },
      });
    }
    return;
  }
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

/** Кнопки етапів рейсу: o:<orderId>:<ACCEPT | UNLOADED | новий статус> */
async function handleOrderButton(q: any, chatId: string, data: string, answer: (t: string, alert?: boolean) => Promise<any>) {
  const [, orderId, action] = data.split(":");
  const u = await userByChat(chatId);
  if (!u || u.isBlocked) return answer("Чат не підключено до акаунта", true);

  let r;
  let label: string;
  if (action === "ACCEPT") {
    r = await respondOrder(u.id, orderId, true);
    label = "Замовлення підтверджено";
  } else if (action === "UNLOADED") {
    r = await markUnloaded(u.id, orderId);
    label = "Розвантажено";
  } else {
    r = await changeOrderStatus(u.id, orderId, action);
    label = translateStatus(action);
  }
  if (!r.ok) return answer(r.error || "Не вдалося", true);

  await answer(`✓ ${label}`);
  // Кнопки в цьому повідомленні більше не потрібні — показуємо, що натиснуто
  if (q.message) {
    await tg("editMessageReplyMarkup", {
      chat_id: chatId,
      message_id: q.message.message_id,
      reply_markup: { inline_keyboard: [[{ text: `✓ ${label}`, url: `${appUrl()}/uk/dashboard/my-orders/${orderId}` }]] },
    });
  }
  await notifyOrderEvent(orderId, action === "ACCEPT" ? "CONFIRMED" : action, u.id);
  if (action === "UNLOADED" || r.backhaul) await suggestBackhaul(orderId);
}
