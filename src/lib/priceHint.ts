// Вантаж висить без пропозицій 2,5 год, а ціна нижча за ринок — підказуємо замовнику підняти ціну.
import { prisma } from "./db";
import { priceAdvice } from "./market";
import { appUrl, ensureTelegramSchema, esc, notifyUser } from "./telegram";

const AFTER_MS = 150 * 60_000;
let lastRun = 0;

export async function sendPriceHints() {
  if (Date.now() - lastRun < 10 * 60_000) return;
  lastRun = Date.now();
  await ensureTelegramSchema();

  const cargos = await prisma.cargo.findMany({
    where: {
      status: "PUBLISHED",
      createdAt: { lt: new Date(Date.now() - AFTER_MS) },
      offers: { none: {} },
      priceOffered: { gt: 0 },
      distanceKm: { gt: 20 },
    },
    select: { id: true, customerId: true, fromCity: true, toCity: true, bodyType: true, priceOffered: true, distanceKm: true },
    orderBy: { createdAt: "asc" },
    take: 20,
  });
  if (!cargos.length) return;

  // Підказку по кожному вантажу шлемо лише раз
  const sent = new Set(
    (await prisma.appSetting.findMany({ where: { key: { in: cargos.map((c) => `pricehint:${c.id}`) } }, select: { key: true } })).map((r) => r.key)
  );

  const { getPrefs, allowed, isQuietNow } = await import("./notifPrefs");
  const prefs = await getPrefs([...new Set(cargos.map((c) => c.customerId))]);

  for (const c of cargos) {
    const key = `pricehint:${c.id}`;
    if (sent.has(key)) continue;
    // Тихі години — не позначаємо як надіслане, порада прийде вранці
    const p = prefs.get(c.customerId)!;
    if (!allowed(p, "price") && p.price && isQuietNow(p)) continue;
    await prisma.appSetting.create({ data: { key, value: new Date().toISOString() } }).catch(() => {});
    const a = await priceAdvice(c).catch(() => null);
    if (!a) continue;
    await notifyUser(
      c.customerId,
      `💡 <b>На вантаж поки немає пропозицій</b>\n${esc(c.fromCity)} → ${esc(c.toCity)}\n` +
        `Ваша ціна: ${c.priceOffered!.toLocaleString("uk-UA")} грн (${a.ownPerKm} грн/км), а ринок зараз — ≈ ${a.marketPerKm} грн/км.\n` +
        `Перевізники частіше відгукуються, якщо ціна в ринку.`,
      [
        [{ text: `⬆️ Підняти до ${a.suggested.toLocaleString("uk-UA")} грн`, callback_data: `p:${c.id}:${a.suggested}` }],
        [{ text: "🔗 Відкрити вантаж", url: `${appUrl()}/uk/dashboard/my-cargos/${c.id}` }],
      ],
      "price"
    ).catch(() => {});
  }
}

/** Замовник змінює ціну свого вантажу (з сайту або кнопкою в боті). Повторно розсилаємо вантаж. */
export async function updateCargoPrice(userId: string, cargoId: string, price: number) {
  if (!Number.isFinite(price) || price < 100 || price > 10_000_000) return { ok: false, error: "Невірна ціна" };
  const c = await prisma.cargo.findUnique({ where: { id: cargoId }, select: { customerId: true, status: true, priceOffered: true } });
  if (!c || c.customerId !== userId) return { ok: false, error: "Вантаж не знайдено" };
  if (c.status !== "PUBLISHED") return { ok: false, error: "Ціну можна змінити лише поки вантаж на біржі" };
  await prisma.cargo.update({ where: { id: cargoId }, data: { priceOffered: Math.round(price) } });
  // Нову ціну отримають і ті, кому вантаж уже надсилали: прибираємо старі сповіщення і запускаємо диспетчер знову
  await prisma.cargoNotification.deleteMany({ where: { cargoId, status: "pending" } });
  const { dispatchCargo } = await import("./matching");
  await dispatchCargo(cargoId).catch((e) => console.error("dispatch після зміни ціни:", e));
  return { ok: true, old: c.priceOffered };
}
