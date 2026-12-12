// Telegram-панель рейсу: після кожного етапу — повідомлення обом сторонам з кнопкою наступного кроку.
import { prisma } from "./db";
import { nextActions, translateStatus } from "./orderStatus";
import { appUrl, esc, notifyUser } from "./telegram";
import { suggestBackhaul } from "./driverSearch";

type Button = { text: string; url?: string; callback_data?: string };

const STEP_ICON: Record<string, string> = {
  CONFIRMED: "✅", ARRIVED_LOADING: "📍", LOADED: "📦", IN_TRANSIT: "🚚", ARRIVED_UNLOADING: "🏁", DELIVERED: "🤝", COMPLETED: "🎉",
};

/** Кнопки наступних дій для сторони замовлення */
function actionButtons(order: { id: string; status: string; unloadingDoneAt: Date | null; unloadingArrivedAt: Date | null }, side: "carrier" | "customer"): Button[][] {
  const rows: Button[][] = nextActions(order.status, side).map((a) => [
    { text: `${STEP_ICON[a.to] || "➡️"} ${a.label}`, callback_data: `o:${order.id}:${a.to}` },
  ]);
  if (side === "carrier" && order.status === "ARRIVED_UNLOADING" && order.unloadingArrivedAt && !order.unloadingDoneAt) {
    rows.unshift([{ text: "📦 Розвантажено", callback_data: `o:${order.id}:UNLOADED` }]);
  }
  rows.push([{ text: "🔗 Відкрити замовлення", url: `${appUrl()}/uk/dashboard/my-orders/${order.id}` }]);
  return rows;
}

async function load(orderId: string) {
  return prisma.order.findUnique({
    where: { id: orderId },
    include: {
      cargo: { select: { fromCity: true, toCity: true, fromAddress: true, toAddress: true, contactPhone: true, loadingDate: true } },
      customer: { select: { name: true, phone: true } },
      carrier: { select: { name: true, phone: true } },
    },
  });
}

/** Повідомлення сторонам після події замовлення. event — новий статус або UNLOADED */
export async function notifyOrderEvent(orderId: string, event: string, actorId: string) {
  try {
    const o = await load(orderId);
    if (!o) return;
    const route = `${esc(o.cargo.fromCity)} → ${esc(o.cargo.toCity)}`;
    const byCarrier = actorId === o.carrierId;

    if (event === "CONFIRMED") {
      // Перевізнику — панель рейсу з контактами і першою кнопкою
      const contact = o.cargo.contactPhone || o.customer.phone;
      await notifyUser(
        o.carrierId,
        `✅ <b>Замовлення підтверджено</b>\n${route}\n📅 Завантаження ${o.cargo.loadingDate.toLocaleDateString("uk-UA", { timeZone: "Europe/Kyiv" })}` +
          `${o.cargo.fromAddress ? `\n📍 ${esc(o.cargo.fromAddress)}` : ""}` +
          `\n👤 ${esc(o.customer.name)}${contact ? ` · ${esc(contact)}` : ""}\n\nВідмічайте етапи кнопками — замовник бачитиме все одразу.`,
        actionButtons(o, "carrier")
      );
      await gpsTipOnce(o.carrierId);
      await notifyUser(o.customerId, `✅ <b>Перевізник підтвердив замовлення</b>\n${route}\n🚚 ${esc(o.carrier.name)}${o.carrier.phone ? ` · ${esc(o.carrier.phone)}` : ""}`, [
        [{ text: "🔗 Відкрити замовлення", url: `${appUrl()}/uk/dashboard/my-orders/${o.id}` }],
      ]);
      // Водію — одразу вантажі на зворотний шлях звідти, куди він їде
      await suggestBackhaul(o.id, "early");
      return;
    }

    const label = event === "UNLOADED" ? "Розвантажено" : translateStatus(event);
    const icon = event === "UNLOADED" ? "📦" : STEP_ICON[event] || "➡️";
    const other = byCarrier ? o.customerId : o.carrierId;
    const otherSide = byCarrier ? "customer" : "carrier";
    const who = byCarrier ? "Перевізник" : "Замовник";

    // Іншій стороні — що сталося, і її кнопки (якщо є дія)
    const extra =
      event === "ARRIVED_UNLOADING" && otherSide === "customer"
        ? "\nКоли вантаж прийнято — підтвердіть отримання."
        : event === "DELIVERED" && otherSide === "carrier"
        ? "\nДякуємо за рейс! Завершіть замовлення — і поставте оцінку замовнику прямо тут."
        : "";
    await notifyUser(other, `${icon} <b>${who}: ${label}</b>\n${route}${extra}`, actionButtons(o, otherSide));

    // Тому, хто натиснув, — наступна кнопка (якщо дія ще є)
    const mySide = byCarrier ? "carrier" : "customer";
    const mine = actionButtons(o, mySide);
    if (mine.length > 1) {
      await notifyUser(actorId, `${icon} Відмічено: <b>${label}</b>\n${route}\nДалі:`, mine);
    }

    // Рейс завершено — обидві сторони оцінюють одна одну кнопками
    if (event === "COMPLETED") {
      await askForReview(o.id, o.carrierId, `замовника <b>${esc(o.customer.name)}</b>`, route);
      await askForReview(o.id, o.customerId, `перевізника <b>${esc(o.carrier.name)}</b>`, route);
    }
  } catch (e) {
    console.error("Telegram: панель рейсу", e);
  }
}

/**
 * Порада про трансляцію геопозиції — один раз за весь час, після першого підтвердженого рейсу.
 * Позначка «вже надсилали» — в AppSetting (ключ gpsTip:<userId>).
 */
async function gpsTipOnce(userId: string) {
  const key = `gpsTip:${userId}`;
  const seen = await prisma.appSetting.findUnique({ where: { key } });
  if (seen) return;
  await prisma.appSetting.create({ data: { key, value: new Date().toISOString() } }).catch(() => null);
  await notifyUser(
    userId,
    `📍 <b>Увімкніть трансляцію геопозиції</b> — і першими отримуйте замовлення поблизу.\n` +
      `Замовник бачить, де вантаж, а бот нагадає про перерву, коли ви довго за кермом. Вимкнути можна будь-коли.\n\n` +
      `Як: 📎 → <b>Геопозиція</b> → <b>Транслювати геопозицію</b> (наприклад, на 8 годин).`
  );
}

/** Кнопки оцінки 1–5 ⭐ (r:<orderId>:<оцінка>). Не питаємо, якщо відгук уже є */
async function askForReview(orderId: string, userId: string, whom: string, route: string) {
  const done = await prisma.review.findUnique({ where: { orderId_authorId: { orderId, authorId: userId } } });
  if (done) return;
  await notifyUser(
    userId,
    `⭐ <b>Оцініть ${whom}</b>\n${route}\nВаша оцінка допоможе іншим не нарватися на несумлінних.`,
    [
      [1, 2, 3, 4, 5].map((n) => ({ text: `${n} ⭐`, callback_data: `r:${orderId}:${n}` })),
      [{ text: "✍️ Написати відгук на сайті", url: `${appUrl()}/uk/dashboard/my-orders/${orderId}` }],
    ]
  );
}

/** Перевізник відмовився / замовник скасував вибір */
export async function notifyOrderDeclined(o: { customerId: string; carrierId: string; cargoId: string }, byCarrier: boolean) {
  try {
    const c = await prisma.cargo.findUnique({ where: { id: o.cargoId }, select: { fromCity: true, toCity: true } });
    const route = c ? `${esc(c.fromCity)} → ${esc(c.toCity)}` : "";
    if (byCarrier) {
      await notifyUser(o.customerId, `↩️ <b>Перевізник відмовився від замовлення</b>\n${route}\nВантаж знову на біржі — оберіть іншу пропозицію.`, [
        [{ text: "Переглянути пропозиції", url: `${appUrl()}/uk/dashboard/my-cargos/${o.cargoId}` }],
      ]);
    } else {
      await notifyUser(o.carrierId, `↩️ Замовник скасував свій вибір\n${route}`);
    }
  } catch (e) {
    console.error("Telegram: відмова", e);
  }
}
