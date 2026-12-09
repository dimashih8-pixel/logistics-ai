// Замовник створює вантаж у Telegram: пише або каже голосом -> бот показує чернетку -> «Опублікувати».
import { prisma } from "./db";
import { parseCargoText, parseCargoVoice, type ParsedCargo } from "./ai";
import { cargoCreateSchema } from "./validation";
import { createCargo } from "./cargoCreate";
import { distanceBetween, geocodePlace } from "./geo";
import { marketPricePerKm } from "./market";
import { bodyTypeLabel } from "./labels";
import { appUrl, ensureTelegramSchema, esc, sendMessage } from "./telegram";

type Draft = ParsedCargo & { distanceKm?: number | null; priceSuggested?: boolean; updatedAt: number };

const DRAFT_TTL_MS = 30 * 60_000; // чернетку можна доповнювати 30 хвилин
const key = (userId: string) => `draft:${userId}`;

async function loadDraft(userId: string): Promise<Draft | null> {
  const row = await prisma.appSetting.findUnique({ where: { key: key(userId) } });
  if (!row) return null;
  try {
    const d = JSON.parse(row.value) as Draft;
    return Date.now() - d.updatedAt < DRAFT_TTL_MS ? d : null;
  } catch {
    return null;
  }
}
async function saveDraft(userId: string, d: Draft) {
  const value = JSON.stringify({ ...d, updatedAt: Date.now() });
  await prisma.appSetting.upsert({ where: { key: key(userId) }, create: { key: key(userId), value }, update: { value } });
}
async function dropDraft(userId: string) {
  await prisma.appSetting.deleteMany({ where: { key: key(userId) } });
}

const tons = (kg: number) => `${(kg / 1000).toLocaleString("uk-UA", { maximumFractionDigits: 2 })} т`;
const dateUa = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("uk-UA", { day: "2-digit", month: "2-digit" });

/** Повідомлення замовника (текст або голос) -> чернетка вантажу */
export async function customerCargoMessage(
  user: { id: string },
  chatId: string,
  input: { text?: string; audioBase64?: string; mime?: string }
) {
  await ensureTelegramSchema();
  const parsed = input.audioBase64 ? await parseCargoVoice(input.audioBase64, input.mime) : await parseCargoText(input.text || "");

  // Якщо чернетка вже є — доповнюємо її (можна дописати "завтра" чи "ціна 12000" окремим повідомленням)
  const prev = await loadDraft(user.id);
  const draft: Draft = { ...(prev || {}), ...parsed, updatedAt: Date.now() };
  if (parsed.priceOffered) draft.priceSuggested = false;

  if (!prev && Object.keys(parsed).length === 0) {
    await sendMessage(
      chatId,
      "📦 Щоб розмістити вантаж, напишіть або скажіть голосом, наприклад:\n<i>Полтава — Харків, завтра, 5 т ТНП на палетах, тент, 12 000 грн</i>"
    );
    return;
  }

  // Відстань і ринкова ціна, коли відомі обидва міста
  const citiesChanged = !prev || prev.fromCity !== draft.fromCity || prev.toCity !== draft.toCity;
  if (draft.fromCity && draft.toCity && (citiesChanged || draft.distanceKm == null)) {
    try {
      const [a, b] = await Promise.all([geocodePlace(draft.fromCity, draft.fromAddress), geocodePlace(draft.toCity, draft.toAddress)]);
      draft.distanceKm = a && b ? (await distanceBetween(a, b)).km : null;
    } catch {
      draft.distanceKm = null;
    }
  }
  if (!draft.priceOffered && draft.distanceKm) {
    const m = await marketPricePerKm(draft.bodyType).catch(() => null);
    if (m) {
      draft.priceOffered = Math.round((m.pricePerKm * draft.distanceKm) / 100) * 100;
      draft.priceSuggested = true;
    }
  }
  await saveDraft(user.id, draft);
  await showDraft(user.id, chatId, draft);
}

function missingFields(d: Draft) {
  const miss: string[] = [];
  if (!d.fromCity) miss.push("звідки");
  if (!d.toCity) miss.push("куди");
  if (!d.weightKg) miss.push("вага");
  if (!d.loadingDate) miss.push("дата завантаження");
  if (!d.priceOffered) miss.push("ціна");
  return miss;
}

async function showDraft(userId: string, chatId: string, d: Draft) {
  const lines = [
    "📝 <b>Чернетка вантажу</b>",
    `📍 ${esc(d.fromCity || "?")}${d.fromAddress ? `, ${esc(d.fromAddress)}` : ""} → ${esc(d.toCity || "?")}${d.toAddress ? `, ${esc(d.toAddress)}` : ""}${d.distanceKm ? ` · ${d.distanceKm} км` : ""}`,
    `📦 ${esc(d.title || "Вантаж")}${d.pallets ? ` · ${d.pallets} пал.` : ""}`,
    `⚖️ ${d.weightKg ? tons(d.weightKg) : "?"} · ${esc(bodyTypeLabel(d.bodyType || "TENT"))}`,
    `📅 ${d.loadingDate ? dateUa(d.loadingDate) : "?"}`,
    `💰 ${d.priceOffered ? `${d.priceOffered.toLocaleString("uk-UA")} грн${d.priceSuggested ? " (ринкова — можна змінити)" : ""}` : "?"}`,
    d.requirements ? `⚠️ ${esc(d.requirements)}` : "",
  ].filter(Boolean);

  const miss = missingFields(d);
  if (miss.length) {
    await sendMessage(
      chatId,
      `${lines.join("\n")}\n\n✍️ Бракує: <b>${miss.join(", ")}</b>. Допишіть одним повідомленням — я доповню чернетку.`,
      [[{ text: "❌ Скасувати", callback_data: "c:del" }]]
    );
    return;
  }
  await sendMessage(chatId, `${lines.join("\n")}\n\nВсе правильно? Щоб змінити — просто напишіть, що виправити (напр. «ціна 14000»).`, [
    [{ text: "✅ Опублікувати", callback_data: "c:pub" }],
    [{ text: "✏️ Детальніше на сайті", url: `${appUrl()}/uk/dashboard/create-cargo` }],
    [{ text: "❌ Скасувати", callback_data: "c:del" }],
  ]);
}

/** Кнопки чернетки: c:pub — опублікувати, c:del — скасувати */
export async function customerDraftButton(user: { id: string; emailVerified: Date | null }, chatId: string, action: string) {
  await ensureTelegramSchema();
  if (action === "del") {
    await dropDraft(user.id);
    return { ok: true, text: "Чернетку скасовано" };
  }
  const d = await loadDraft(user.id);
  if (!d) return { ok: false, text: "Чернетка застаріла — опишіть вантаж ще раз" };
  if (missingFields(d).length) return { ok: false, text: `Бракує: ${missingFields(d).join(", ")}` };
  if (process.env.REQUIRE_EMAIL_VERIFICATION === "true" && !user.emailVerified) {
    return { ok: false, text: "Спершу підтвердіть email — посилання в листі від сайту" };
  }

  const profile = await prisma.user.findUnique({ where: { id: user.id }, select: { phone: true } });
  const parsed = cargoCreateSchema.safeParse({
    fromCity: d.fromCity,
    toCity: d.toCity,
    // Адреса не вказана — пишемо місто, точну адресу замовник уточнить водію після підтвердження
    fromAddress: d.fromAddress || `${d.fromCity} (адресу уточнить замовник)`,
    toAddress: d.toAddress || `${d.toCity} (адресу уточнить замовник)`,
    title: d.title || "Вантаж",
    category: d.category || "GENERAL",
    mode: d.category === "DANGEROUS" ? "DOCUMENTS" : "QUICK",
    weightKg: d.weightKg,
    volumeM3: d.volumeM3,
    pallets: d.pallets,
    lengthM: d.lengthM,
    widthM: d.widthM,
    heightM: d.heightM,
    tempMin: d.tempMin,
    tempMax: d.tempMax,
    bodyType: d.bodyType || "TENT",
    priceOffered: d.priceOffered,
    loadingDate: d.loadingDate,
    requirements: d.requirements,
    notes: [d.notes, "Створено через Telegram-бота"].filter(Boolean).join(". "),
    contactPhone: d.contactPhone || profile?.phone || "",
  });
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const field = String(first?.path?.[0] || "");
    const msg = field === "contactPhone" ? "Додайте телефон: напишіть «тел 099…»" : `Перевірте поле «${field}»: ${first?.message}`;
    return { ok: false, text: msg };
  }

  const cargo = await createCargo(user.id, parsed.data);
  await dropDraft(user.id);
  await sendMessage(
    chatId,
    `✅ <b>Вантаж опубліковано!</b>\n${esc(cargo.fromCity)} → ${esc(cargo.toCity)}\nНадсилаємо його перевізникам поруч. Пропозиції приходитимуть сюди.`,
    [[{ text: "🔗 Відкрити вантаж", url: `${appUrl()}/uk/dashboard/my-cargos/${cargo.id}` }]]
  );
  return { ok: true, text: "Опубліковано ✅" };
}
