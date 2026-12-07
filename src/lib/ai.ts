// ШІ-диспетчер: розбір вантажу з тексту через Google Gemini (є безкоштовний ліміт).
// Ключ: GEMINI_API_KEY (aistudio.google.com → Get API key). Модель можна змінити в GEMINI_MODEL.

import { BODY_TYPES } from "./labels";

const CATEGORY_CODES = [
  "GENERAL", "BULK", "METAL", "PALLETIZED", "LIQUID", "PERISHABLE", "FROZEN",
  "DANGEROUS", "OVERSIZED", "CONTAINER", "LIVESTOCK", "VEHICLES", "FRAGILE", "OTHER",
];
const BODY_CODES = BODY_TYPES.map(([code]) => code);
// Перша модель — з налаштувань або швидка дешева; якщо її вимкнули, пробуємо наступну
const MODELS = [process.env.GEMINI_MODEL, "gemini-3.1-flash-lite", "gemini-2.5-flash"].filter(Boolean) as string[];

export type ParsedCargo = {
  fromCity?: string;
  fromAddress?: string;
  toCity?: string;
  toAddress?: string;
  title?: string;
  category?: string;
  bodyType?: string;
  weightKg?: number;
  volumeM3?: number;
  pallets?: number;
  lengthM?: number;
  widthM?: number;
  heightM?: number;
  tempMin?: number;
  tempMax?: number;
  loadingDate?: string; // YYYY-MM-DD
  priceOffered?: number;
  contactPhone?: string;
  requirements?: string;
  notes?: string;
};

export const aiConfigured = () => Boolean(process.env.GEMINI_API_KEY);

const num = { type: "NUMBER" };
const str = { type: "STRING" };
const SCHEMA = {
  type: "OBJECT",
  properties: {
    fromCity: str, fromAddress: str, toCity: str, toAddress: str, title: str,
    category: { type: "STRING", enum: CATEGORY_CODES },
    bodyType: { type: "STRING", enum: BODY_CODES },
    weightKg: num, volumeM3: num, pallets: num, lengthM: num, widthM: num, heightM: num,
    tempMin: num, tempMax: num, loadingDate: str, priceOffered: num,
    contactPhone: str, requirements: str, notes: str,
  },
};

function prompt(text: string, today: string) {
  return `Ти диспетчер української вантажної біржі. Витягни з повідомлення замовника дані вантажу.
Сьогодні ${today} (Київ). Правила:
- Міста пиши українською з великої літери у називному відмінку ("з Полтави" → "Полтава", "харьков" → "Харків").
- Адреси — лише якщо вказані (вулиця, будинок, склад), українською.
- title — короткий опис вантажу українською, 2–6 слів, з великої літери (напр. "ТНП на палетах").
- Вага в кг: "5т" → 5000, "20 тонн" → 20000.
- bodyType: коди ${BODY_CODES.join(", ")}. Якщо тип кузова не сказано — підбери за вантажем (звичайний вантаж і палети → TENT, заморожене → REEFER, зерно → GRAIN, пісок/щебінь → TIPPER).
- category: коди ${CATEGORY_CODES.join(", ")}.
- loadingDate у форматі YYYY-MM-DD: "завтра", "в понеділок", "15 числа" рахуй від сьогодні. Якщо дати немає — не заповнюй.
- priceOffered — лише якщо ціну названо, у гривнях за весь рейс ("25к" → 25000).
- contactPhone — лише якщо є номер.
- requirements — особливі вимоги (гідроборт, ремні, ADR, бічне завантаження).
- notes — інші корисні деталі (час завантаження, рампа).
- Нічого не вигадуй: якщо даних немає — пропусти поле.

Повідомлення замовника:
"""${text}"""`;
}

export async function parseCargoText(text: string): Promise<ParsedCargo> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY не задано");
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Kyiv" });

  let lastError = "";
  for (const model of MODELS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt(text, today) }] }],
            generationConfig: {
              temperature: 0,
              responseMimeType: "application/json",
              responseSchema: SCHEMA,
            },
          }),
        }
      );
      if (res.status === 404) {
        lastError = `модель ${model} недоступна`;
        continue;
      }
      if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const data = await res.json();
      const raw = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "{}";
      return clean(JSON.parse(raw));
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(lastError || "Gemini недоступний");
}

// Відкидаємо все, що не схоже на правду, — краще порожнє поле, ніж вигадане
function clean(d: any): ParsedCargo {
  const out: ParsedCargo = {};
  const s = (v: any, max = 200) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  const n = (v: any, min: number, max: number) =>
    typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : undefined;

  out.fromCity = s(d.fromCity, 80);
  out.fromAddress = s(d.fromAddress);
  out.toCity = s(d.toCity, 80);
  out.toAddress = s(d.toAddress);
  out.title = s(d.title, 120);
  out.category = CATEGORY_CODES.includes(d.category) ? d.category : undefined;
  out.bodyType = BODY_CODES.includes(d.bodyType) ? d.bodyType : undefined;
  out.weightKg = n(d.weightKg, 1, 200000) && Math.round(d.weightKg);
  out.volumeM3 = n(d.volumeM3, 0.1, 500);
  out.pallets = n(d.pallets, 1, 100) && Math.round(d.pallets);
  out.lengthM = n(d.lengthM, 0.1, 50);
  out.widthM = n(d.widthM, 0.1, 10);
  out.heightM = n(d.heightM, 0.1, 10);
  out.tempMin = n(d.tempMin, -40, 40);
  out.tempMax = n(d.tempMax, -40, 40);
  out.priceOffered = n(d.priceOffered, 100, 10000000) && Math.round(d.priceOffered);
  out.contactPhone = s(d.contactPhone, 30);
  out.requirements = s(d.requirements, 300);
  out.notes = s(d.notes, 300);
  const date = s(d.loadingDate, 10);
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date))) out.loadingDate = date;

  for (const k of Object.keys(out) as (keyof ParsedCargo)[]) if (out[k] === undefined) delete out[k];
  return out;
}
