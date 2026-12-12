// ШІ-диспетчер: розбір вантажу з тексту через Google Gemini (є безкоштовний ліміт).
// Ключ: GEMINI_API_KEY (aistudio.google.com → Get API key). Модель можна змінити в GEMINI_MODEL.

import { BODY_TYPES } from "./labels";

const CATEGORY_CODES = [
  "GENERAL", "BULK", "METAL", "PALLETIZED", "LIQUID", "PERISHABLE", "FROZEN",
  "DANGEROUS", "OVERSIZED", "CONTAINER", "LIVESTOCK", "VEHICLES", "FRAGILE", "OTHER",
];
const BODY_CODES = BODY_TYPES.map(([code]) => code);
// Перша модель — з налаштувань або швидка дешева; якщо її вимкнули, пробуємо наступну
const MODELS = [
  process.env.GEMINI_MODEL,
  "gemini-flash-lite-latest",
  "gemini-flash-latest",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash",
].filter(Boolean) as string[];

// Модель, яка точно спрацювала, — запам'ятовуємо до перезапуску сервера
let workingModel: string | null = null;

/** Питаємо в Google, які моделі доступні цьому ключу, і обираємо швидку текстову */
async function discoverModels(key: string): Promise<string[]> {
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", {
      headers: { "x-goog-api-key": key },
    });
    if (!res.ok) {
      console.error("Gemini список моделей:", res.status, (await res.text().catch(() => "")).slice(0, 300));
      return [];
    }
    const data = await res.json();
    const names: string[] = (data.models || [])
      .filter((m: any) => (m.supportedGenerationMethods || []).includes("generateContent"))
      .map((m: any) => String(m.name).replace(/^models\//, ""))
      .filter((n: string) => n.includes("flash") && !/image|tts|live|audio|vision|embed|transcribe|omni|robotics/.test(n));
    // Спершу стабільні, потім preview; серед них lite (дешевші й швидші)
    const score = (n: string) => (n.includes("preview") || n.includes("exp") ? 2 : 0) + (n.includes("lite") ? 0 : 1);
    names.sort((a, b) => score(a) - score(b));
    console.log("Gemini: доступні моделі", names.join(", "));
    return names;
  } catch (e) {
    console.error("Gemini список моделей недоступний:", e);
    return [];
  }
}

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

export class AiError extends Error {
  constructor(public userMessage: string, detail: string) {
    super(detail);
  }
}

// Ключі нового формату (AQ.…) деякі сервери Google приймають лише одним зі способів,
// тому пробуємо по черзі: заголовок, параметр в адресі, Bearer
const AUTH_WAYS = ["header", "query", "bearer"] as const;

async function callGemini(model: string, key: string, body: string, way: (typeof AUTH_WAYS)[number]) {
  const base = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (way === "header") headers["x-goog-api-key"] = key;
  if (way === "bearer") headers["Authorization"] = `Bearer ${key}`;
  const url = way === "query" ? `${base}?key=${encodeURIComponent(key)}` : base;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    return await fetch(url, { method: "POST", headers, body, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const kyivToday = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Kyiv" });

export async function parseCargoText(text: string): Promise<ParsedCargo> {
  return clean(await geminiJson([{ text: prompt(text, kyivToday()) }], SCHEMA));
}

/** Те саме з голосового: Gemini слухає аудіо і витягує поля вантажу */
export async function parseCargoVoice(audioBase64: string, mime = "audio/ogg"): Promise<ParsedCargo> {
  const parts = [
    { text: prompt("(див. голосове повідомлення нижче)", kyivToday()) },
    { inline_data: { mime_type: mime, data: audioBase64 } },
  ];
  return clean(await geminiJson(parts, SCHEMA));
}

/** Запит до Gemini з відповіддю у JSON за схемою. parts — текст і/або аудіо (inline_data). */
async function geminiJson(parts: any[], schema: any): Promise<any> {
  const raw = await geminiCall({
    contents: [{ role: "user", parts }],
    generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: schema },
  });
  try {
    return JSON.parse(raw || "{}");
  } catch {
    throw new AiError("ШІ відповів незрозуміло, спробуйте ще раз", raw.slice(0, 300));
  }
}

/** Звичайна текстова відповідь: системна інструкція + історія розмови */
export async function geminiChat(system: string, history: { role: "user" | "model"; text: string }[]): Promise<string> {
  const raw = await geminiCall({
    systemInstruction: { parts: [{ text: system }] },
    contents: history.map((m) => ({ role: m.role, parts: [{ text: m.text }] })),
    generationConfig: { temperature: 0.3, maxOutputTokens: 600 },
  });
  return raw.trim();
}

/** Запит до Gemini з перебором моделей і способів передачі ключа; повертає текст відповіді */
async function geminiCall(payload: Record<string, unknown>): Promise<string> {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  if (!key) throw new AiError("ШІ ще не підключено", "GEMINI_API_KEY не задано");
  const body = JSON.stringify(payload);

  let lastStatus = 0;
  let lastText = "";
  const tried = new Set<string>();
  let candidates = workingModel ? [workingModel, ...MODELS] : [...MODELS];
  let discovered = false;
  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    if (tried.has(model)) continue;
    tried.add(model);
    for (const way of AUTH_WAYS) {
      let res: Response;
      try {
        res = await callGemini(model, key, body, way);
      } catch (e) {
        throw new AiError("ШІ не відповів вчасно, спробуйте ще раз", String(e));
      }
      if (res.ok) {
        const data = await res.json();
        const raw: string = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "";
        workingModel = model;
        return raw;
      }
      lastStatus = res.status;
      lastText = (await res.text().catch(() => "")).slice(0, 500);
      console.error(`Gemini ${model} (${way}): ${res.status} ${lastText}`);
      // Ключ не прийняли цим способом — пробуємо інший спосіб передачі
      if (res.status === 401 || res.status === 403) continue;
      // Модель недоступна або в неї вичерпано ліміт — пробуємо наступну модель
      break;
    }
    // Жодна з відомих моделей не підійшла — питаємо в Google список доступних
    if (i === candidates.length - 1 && !discovered && (lastStatus === 404 || lastStatus === 429)) {
      discovered = true;
      candidates = [...candidates, ...(await discoverModels(key)).filter((m) => !tried.has(m)).slice(0, 5)];
    }
  }

  if (lastStatus === 401 || lastStatus === 403) {
    throw new AiError(`Google не приймає ключ Gemini (${lastStatus}). Перевірте GEMINI_API_KEY`, lastText);
  }
  if (lastStatus === 429) {
    await import("./alerts").then((m) => m.limitAlert("gemini", "out")).catch(() => {});
    throw new AiError("Ліміт безкоштовних запитів Gemini вичерпано (429). Спробуйте пізніше", lastText);
  }
  if (lastStatus === 404) {
    throw new AiError("Google не знайшов жодної доступної моделі Gemini для цього ключа (404)", lastText);
  }
  throw new AiError(`Помилка ШІ (${lastStatus || "немає зв'язку"})`, lastText);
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

// ---------- Запит водителя: "я в Полтаві, тент 20 т, вільний завтра, в бік Києва" ----------

export type DriverRequest = {
  city?: string;        // де зараз водій / машина
  bodyType?: string;    // тип кузова
  capacityKg?: number;  // вантажопідйомність
  date?: string;        // з якого дня вільний, YYYY-MM-DD
  toCity?: string;      // бажаний напрямок
  minPrice?: number;    // мінімальна ціна за рейс, грн
  transcript?: string;  // що сказав водій (для голосових)
  notAboutCargo?: boolean; // повідомлення не про пошук вантажу
};

const DRIVER_SCHEMA = {
  type: "OBJECT",
  properties: {
    city: str,
    bodyType: { type: "STRING", enum: BODY_CODES },
    capacityKg: num,
    date: str,
    toCity: str,
    minPrice: num,
    transcript: str,
    notAboutCargo: { type: "BOOLEAN" },
  },
};

function driverPrompt(today: string, voice: boolean) {
  return `Ти диспетчер української вантажної біржі. Водій-перевізник шукає вантаж і ${voice ? "надіслав голосове повідомлення" : "написав повідомлення"}.
Сьогодні ${today} (Київ). Витягни:
- city — місто, де зараз водій або машина, українською в називному відмінку з великої літери ("в Харькове" → "Харків").
- bodyType — тип кузова, коди: ${BODY_CODES.join(", ")} ("фура", "тент", "шторка" → TENT; "реф", "холодильник" → REEFER; "ізотерм" → ISOTHERM). Якщо не сказано — пропусти.
- capacityKg — вантажопідйомність у кг ("20т", "двадцятка" → 20000; "п'ятитонник" → 5000).
- date — з якого дня вільний, YYYY-MM-DD ("сьогодні", "завтра", "в понеділок" рахуй від сьогодні). Не сказано — пропусти.
- toCity — бажаний напрямок/місто розвантаження, якщо названо ("в бік Києва" → "Київ"; "куди завгодно" — пропусти).
- minPrice — мінімальна ціна за рейс у гривнях, якщо названо.
${voice ? "- transcript — дослівно, що сказав водій (коротко).\n" : ""}- notAboutCargo = true, якщо повідомлення взагалі не про пошук вантажу (привітання, питання не по темі).
Нічого не вигадуй.`;
}

export async function parseDriverRequest(input: { text?: string; audioBase64?: string; mime?: string }): Promise<DriverRequest> {
  const voice = Boolean(input.audioBase64);
  const parts: any[] = [{ text: driverPrompt(kyivToday(), voice) }];
  if (voice) parts.push({ inline_data: { mime_type: input.mime || "audio/ogg", data: input.audioBase64 } });
  else parts.push({ text: `Повідомлення водія:\n"""${(input.text || "").slice(0, 1000)}"""` });

  const d = await geminiJson(parts, DRIVER_SCHEMA);
  const out: DriverRequest = {};
  const s = (v: any, max = 80) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  out.city = s(d.city);
  out.toCity = s(d.toCity);
  out.transcript = s(d.transcript, 300);
  out.bodyType = BODY_CODES.includes(d.bodyType) ? d.bodyType : undefined;
  if (typeof d.capacityKg === "number" && d.capacityKg > 0) {
    const kg = d.capacityKg < 100 ? d.capacityKg * 1000 : d.capacityKg; // "20" без одиниць — це тонни
    if (kg <= 200000) out.capacityKg = Math.round(kg);
  }
  if (typeof d.minPrice === "number" && d.minPrice >= 100 && d.minPrice <= 10000000) out.minPrice = Math.round(d.minPrice);
  const date = s(d.date, 10);
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date))) out.date = date;
  out.notAboutCargo = d.notAboutCargo === true;
  for (const k of Object.keys(out) as (keyof DriverRequest)[]) if (out[k] === undefined) delete out[k];
  return out;
}
