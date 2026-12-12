"use client";
import { useState, useEffect, Suspense } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { PhoneInput } from "../../../../components/PhoneInput";
import { BODY_TYPES } from "../../../../lib/labels";

const CATEGORIES: [string, string][] = [
  ["GENERAL", "Звичайний"],
  ["PALLETIZED", "На палетах"],
  ["BULK", "Сипучий"],
  ["METAL", "Метал"],
  ["LIQUID", "Рідкий"],
  ["PERISHABLE", "Швидкопсувний"],
  ["FROZEN", "Заморожений"],
  ["FRAGILE", "Крихкий"],
  ["OVERSIZED", "Негабаритний"],
  ["CONTAINER", "Контейнер"],
  ["VEHICLES", "Транспортні засоби"],
  ["LIVESTOCK", "Тварини"],
  ["DANGEROUS", "Небезпечний (ADR)"],
  ["OTHER", "Інше"],
];

// Типи кузова і категорії, для яких показуємо температурний режим
const TEMP_BODIES = ["REEFER", "ISOTHERM"];
const TEMP_CATEGORIES = ["PERISHABLE", "FROZEN"];

const inputCls = "w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition";
const labelCls = "block text-zinc-400 text-sm mb-2";

// useSearchParams потребує Suspense під час збірки
export default function CreateCargoPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-zinc-950" />}>
      <CreateCargoForm />
    </Suspense>
  );
}

function CreateCargoForm() {
  const { data: session } = useSession();
  const router = useRouter();
  const [formData, setFormData] = useState({
    fromCity: "",
    fromAddress: "",
    toCity: "",
    toAddress: "",
    title: "",
    category: "GENERAL",
    weightKg: "",
    volumeM3: "",
    lengthM: "",
    widthM: "",
    heightM: "",
    pallets: "",
    tempMin: "",
    tempMax: "",
    requirements: "",
    bodyType: "TENT",
    mode: "QUICK",
    distanceKm: "",
    pricePerKm: "",
    priceOffered: "",
    loadingDate: "",
    notes: "",
    contactPhone: "",
  });
  const [riskZone, setRiskZone] = useState(false);

  // Режим редагування: /uk/dashboard/create-cargo?edit=<id>
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");
  const [editLoaded, setEditLoaded] = useState(false);
  const [hasOffers, setHasOffers] = useState(false);
  useEffect(() => {
    if (!editId) return;
    fetch(`/api/cargos/${editId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => {
        if (!c) return;
        const str = (v: any) => (v === null || v === undefined ? "" : String(v));
        setFormData((prev) => ({
          ...prev,
          fromCity: str(c.fromCity), fromAddress: str(c.fromAddress), toCity: str(c.toCity), toAddress: str(c.toAddress),
          title: str(c.title), category: str(c.category) || "GENERAL", weightKg: c.weightKg ? String(c.weightKg / 1000) : "",
          volumeM3: str(c.volumeM3), lengthM: str(c.lengthM), widthM: str(c.widthM), heightM: str(c.heightM), pallets: str(c.pallets),
          tempMin: str(c.tempMin), tempMax: str(c.tempMax), requirements: str(c.requirements), bodyType: str(c.bodyType) || "TENT",
          mode: str(c.mode) || "QUICK", distanceKm: str(c.distanceKm), pricePerKm: str(c.pricePerKm), priceOffered: str(c.priceOffered),
          loadingDate: c.loadingDate ? String(c.loadingDate).slice(0, 10) : "", notes: str(c.notes), contactPhone: str(c.contactPhone),
        }));
        setRiskZone(Boolean(c.riskZone));
        if (c.volumeM3 || c.lengthM || c.requirements) setShowMore(true);
        setEditLoaded(true);
      });
    fetch(`/api/offers?cargoId=${editId}`).then((r) => (r.ok ? r.json() : [])).then((o) => setHasOffers(Array.isArray(o) && o.some((x: any) => x.status === "pending"))).catch(() => {});
  }, [editId]);
  const [showMore, setShowMore] = useState(false);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  // ШІ-диспетчер: вантаж описують звичайним текстом, форма заповнюється сама
  const [aiEnabled, setAiEnabled] = useState(false);
  const [aiText, setAiText] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiResult, setAiResult] = useState<{ filled: number; distanceKm: number | null; distanceIsRoad: boolean; suggestedPrice: number | null; pricePerKm: number | null; samples: number } | null>(null);

  useEffect(() => {
    fetch("/api/ai/parse-cargo").then((r) => r.json()).then((d) => setAiEnabled(Boolean(d.enabled))).catch(() => {});
  }, []);

  const runAi = async () => {
    setAiError("");
    setAiResult(null);
    setAiBusy(true);
    try {
      const res = await fetch("/api/ai/parse-cargo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: aiText }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAiError(data.error || "Не вдалося розібрати текст");
        return;
      }
      const f = data.fields || {};
      const updates: Record<string, string> = {};
      for (const [k, v] of Object.entries(f)) {
        if (k in formData && v !== null && v !== undefined && v !== "") {
          // ШІ повертає кг, а в формі тонни
          updates[k] = k === "weightKg" ? String(Number(v) / 1000) : String(v);
        }
      }
      if (data.distanceKm) updates.distanceKm = String(data.distanceKm);
      if (data.market?.pricePerKm && !f.priceOffered) updates.pricePerKm = String(data.market.pricePerKm);
      if (data.suggestedPrice && !f.priceOffered) updates.priceOffered = String(data.suggestedPrice);
      // Небезпечний вантаж — лише з документами
      if (updates.category === "DANGEROUS") updates.mode = "DOCUMENTS";
      setFormData((prev) => ({ ...prev, ...updates }));
      if (updates.volumeM3 || updates.lengthM || updates.requirements) setShowMore(true);
      setAiResult({
        filled: Object.keys(f).length,
        distanceKm: data.distanceKm ?? null,
        distanceIsRoad: Boolean(data.distanceIsRoad),
        suggestedPrice: f.priceOffered ? null : data.suggestedPrice ?? null,
        pricePerKm: data.market?.pricePerKm ?? null,
        samples: data.market?.samples ?? 0,
      });
    } catch {
      setAiError("Немає зв'язку з сервером");
    } finally {
      setAiBusy(false);
    }
  };

  const set = (field: keyof typeof formData) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setFormData((f) => ({ ...f, [field]: e.target.value }));

  const needsTemp = TEMP_BODIES.includes(formData.bodyType) || TEMP_CATEGORIES.includes(formData.category);
  const showPallets = formData.category === "PALLETIZED" || showMore;
  const isDangerous = formData.category === "DANGEROUS";
  const calculatedPrice = Math.round(Number(formData.distanceKm) * Number(formData.pricePerKm)) || 0;

  const setCategory = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const category = e.target.value;
    // Небезпечний вантаж — лише з документами
    setFormData((f) => ({ ...f, category, mode: category === "DANGEROUS" ? "DOCUMENTS" : f.mode }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.user?.id) return;
    setError("");
    setSending(true);

    const dataToSend = {
      ...formData,
      riskZone,
      // У формі тонни, на сервер — кілограми
      weightKg: String(Math.round(Number(String(formData.weightKg).replace(",", ".")) * 1000)),
      // Температуру не надсилаємо, якщо поле приховане
      tempMin: needsTemp ? formData.tempMin : "",
      tempMax: needsTemp ? formData.tempMax : "",
    };

    const res = await fetch(editId ? `/api/cargos/${editId}` : "/api/cargos", {
      method: editId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(dataToSend),
    });

    setSending(false);
    if (res.ok) {
      router.push(editId ? `/uk/dashboard/my-cargos/${editId}` : "/uk/dashboard/my-cargos");
    } else {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Помилка створення вантажу");
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-4xl mx-auto bg-zinc-900 p-6 md:p-8 rounded-3xl shadow-2xl border border-zinc-800">
        <div className="flex justify-between items-center mb-8 border-b border-zinc-800 pb-4">
          <h1 className="text-3xl font-bold text-white">{editId ? "Редагувати вантаж" : "Створити вантаж"}</h1>
          <Link href="/uk/dashboard" className="text-zinc-400 hover:text-white transition">← Назад</Link>
        </div>

        {editId && hasOffers && (
          <p className="mb-6 p-3 rounded-xl bg-yellow-500/10 border border-yellow-500/30 text-yellow-100 text-sm">
            ⚠️ На вантаж уже є пропозиції. Якщо змінити маршрут, вагу, кузов, дату чи ціну — їх буде скасовано, перевізники отримають сповіщення, а вантаж розішлеться заново.
          </p>
        )}
        {editId && !editLoaded && <p className="mb-6 text-zinc-400">Завантажуємо вантаж…</p>}

        {aiEnabled && !editId && (
          <div className="mb-8 p-5 rounded-2xl border border-blue-500/40 bg-blue-600/10">
            <p className="text-white font-bold mb-1">🤖 ШІ-диспетчер</p>
            <p className="text-zinc-400 text-sm mb-3">
              Напишіть як у месенджері — ШІ сам заповнить форму, порахує відстань і підкаже ціну. Потім перевірте поля нижче.
            </p>
            <textarea
              value={aiText}
              onChange={(e) => setAiText(e.target.value)}
              rows={3}
              maxLength={2000}
              placeholder="Наприклад: Полтава — Харків, завтра, 5 т ТНП на палетах, 12 палет, тент, вул. Зіньківська 12, тел 0991234567"
              className={`${inputCls} resize-y`}
            />
            <button
              type="button"
              onClick={runAi}
              disabled={aiBusy || aiText.trim().length < 10}
              className="mt-3 w-full sm:w-auto px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl transition"
            >
              {aiBusy ? "Розбираю..." : "✨ Заповнити форму"}
            </button>
            {aiError && <p className="text-red-400 text-sm mt-3">{aiError}</p>}
            {aiResult && (
              <div className="text-sm mt-3 space-y-1">
                <p className="text-green-400">✓ Заповнено полів: {aiResult.filled}. Перевірте і допишіть те, чого бракує.</p>
                {aiResult.distanceKm && (
                  <p className="text-zinc-300">📏 Відстань: {aiResult.distanceIsRoad ? "" : "≈ "}{aiResult.distanceKm} км{aiResult.distanceIsRoad ? " по дорозі" : " по прямій"}</p>
                )}
                {aiResult.suggestedPrice && aiResult.pricePerKm && (
                  <p className="text-zinc-300">💰 Ринкова ціна: ~{aiResult.suggestedPrice.toLocaleString("uk-UA")} грн ({aiResult.pricePerKm} грн/км, за {aiResult.samples} схожими рейсами)</p>
                )}
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-8">
          {/* Режим оформлення */}
          <div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={isDangerous}
                onClick={() => setFormData((f) => ({ ...f, mode: "QUICK" }))}
                className={`p-4 rounded-2xl border text-left transition disabled:opacity-40 ${formData.mode === "QUICK" ? "border-blue-500 bg-blue-600/10" : "border-zinc-700 hover:border-zinc-500"}`}
              >
                <p className="text-white font-bold">⚡ Швидке перевезення</p>
                <p className="text-zinc-400 text-sm">Лише потрібні поля, без документів і анкет</p>
              </button>
              <button
                type="button"
                onClick={() => setFormData((f) => ({ ...f, mode: "DOCUMENTS" }))}
                className={`p-4 rounded-2xl border text-left transition ${formData.mode === "DOCUMENTS" ? "border-blue-500 bg-blue-600/10" : "border-zinc-700 hover:border-zinc-500"}`}
              >
                <p className="text-white font-bold">📄 Оформлення з документами</p>
                <p className="text-zinc-400 text-sm">Договір, ТТН, рахунок, акт, КЕП</p>
              </button>
            </div>
            {formData.mode === "DOCUMENTS" && (
              <p className="text-yellow-400 text-sm mt-3">
                Після підтвердження замовлення обидві сторони зможуть додавати в замовлення договір, ТТН/CMR, рахунок і акт (фото або PDF). Електронний підпис (КЕП) — згодом.
              </p>
            )}
            {isDangerous && (
              <p className="text-red-400 text-sm mt-3">
                ⚠️ Небезпечний вантаж (ADR) перевозиться лише з супровідними документами і водієм з допуском ADR, тому швидкий режим недоступний.
              </p>
            )}
            {formData.category === "LIVESTOCK" && (
              <p className="text-yellow-400 text-sm mt-3">
                ⚠️ Для перевезення тварин потрібні ветеринарні супровідні документи.
              </p>
            )}
          </div>

          {/* Маршрут */}
          <div>
            <h2 className="text-xl font-bold text-blue-400 mb-4">📍 Маршрут та дата</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Звідки (місто)</label>
                <input type="text" placeholder="Київ" required value={formData.fromCity} onChange={set("fromCity")} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Адреса завантаження</label>
                <input type="text" placeholder="вул. Промислова, 5" required value={formData.fromAddress} onChange={set("fromAddress")} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Куди (місто)</label>
                <input type="text" placeholder="Полтава" required value={formData.toCity} onChange={set("toCity")} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Адреса розвантаження</label>
                <input type="text" placeholder="вул. Зіньківська, 12" required value={formData.toAddress} onChange={set("toAddress")} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Дата завантаження</label>
                <input type="date" required value={formData.loadingDate} onChange={set("loadingDate")} className={inputCls} />
              </div>
            </div>
          </div>

          {/* Вантаж */}
          <div>
            <h2 className="text-xl font-bold text-blue-400 mb-4">📦 Вантаж</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              <div className="md:col-span-2">
                <label className={labelCls}>Опис вантажу</label>
                <input type="text" placeholder="Гумові вироби на палетах" required value={formData.title} onChange={set("title")} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Тип вантажу</label>
                <select value={formData.category} onChange={setCategory} className={inputCls}>
                  {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Потрібен транспорт</label>
                <select value={formData.bodyType} onChange={set("bodyType")} className={inputCls}>
                  {BODY_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Вага (тонн)</label>
                <input type="number" inputMode="decimal" min="0.01" step="0.01" placeholder="20" required value={formData.weightKg} onChange={set("weightKg")} className={inputCls} />
              </div>
              {showPallets && (
                <div>
                  <label className={labelCls}>Кількість палет</label>
                  <input type="number" min="1" placeholder="33" value={formData.pallets} onChange={set("pallets")} className={inputCls} />
                </div>
              )}
            </div>

            {needsTemp && (
              <div className="grid grid-cols-2 gap-4 mb-4">
                <div>
                  <label className={labelCls}>Температура від (°C)</label>
                  <input type="number" step="1" placeholder="+2" value={formData.tempMin} onChange={set("tempMin")} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Температура до (°C)</label>
                  <input type="number" step="1" placeholder="+6" value={formData.tempMax} onChange={set("tempMax")} className={inputCls} />
                </div>
              </div>
            )}

            <button type="button" onClick={() => setShowMore((v) => !v)} className="text-blue-400 text-sm hover:underline">
              {showMore ? "− Сховати додаткові параметри" : "+ Об'єм, габарити, палети, особливі вимоги"}
            </button>

            {showMore && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4">
                <div>
                  <label className={labelCls}>Об'єм (м³)</label>
                  <input type="number" step="0.1" placeholder="82" value={formData.volumeM3} onChange={set("volumeM3")} className={inputCls} />
                </div>
                <div className="col-span-1 md:col-span-3">
                  <label className={labelCls}>Габарити (Д × Ш × В), м</label>
                  <div className="flex gap-2">
                    <input type="number" step="0.1" placeholder="Д" value={formData.lengthM} onChange={set("lengthM")} className={inputCls} />
                    <input type="number" step="0.1" placeholder="Ш" value={formData.widthM} onChange={set("widthM")} className={inputCls} />
                    <input type="number" step="0.1" placeholder="В" value={formData.heightM} onChange={set("heightM")} className={inputCls} />
                  </div>
                </div>
                <div className="col-span-2 md:col-span-4">
                  <label className={labelCls}>Особливі вимоги</label>
                  <input type="text" placeholder="Гідроборт, бічне завантаження, ремні..." value={formData.requirements} onChange={set("requirements")} className={inputCls} />
                </div>
              </div>
            )}
          </div>

          {/* Зона ризику */}
          <label className="flex items-start gap-3 p-4 rounded-2xl border border-orange-500/40 bg-orange-500/10 cursor-pointer">
            <input type="checkbox" checked={riskZone} onChange={(e) => setRiskZone(e.target.checked)} className="mt-1 w-5 h-5 accent-orange-500" />
            <span>
              <span className="block text-white font-bold">⚠️ Зона ризику</span>
              <span className="block text-zinc-300 text-sm">
                Маршрут проходить через прифронтові території чи зону бойових дій. Перевізники побачать позначку заздалегідь і
                зможуть відмовитися до завантаження без штрафу. Рекомендуємо закласти надбавку до ціни.
              </span>
            </span>
          </label>

          {/* Ціна і контакти */}
          <div>
            <h2 className="text-xl font-bold text-blue-400 mb-4">💰 Ціна та контакти</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-2">
              <div>
                <label className={labelCls}>Відстань (км)</label>
                <input type="number" placeholder="350" value={formData.distanceKm} onChange={set("distanceKm")} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Ціна за 1 км (грн)</label>
                <input type="number" placeholder="30" value={formData.pricePerKm} onChange={set("pricePerKm")} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Ціна за перевезення (грн)</label>
                <input type="number" min="1" placeholder="22000" required value={formData.priceOffered} onChange={set("priceOffered")} className={`${inputCls} font-bold text-green-400`} />
              </div>
            </div>
            {calculatedPrice > 0 && String(calculatedPrice) !== formData.priceOffered && (
              <button
                type="button"
                onClick={() => setFormData((f) => ({ ...f, priceOffered: String(calculatedPrice) }))}
                className="text-green-400 text-sm hover:underline mb-4"
              >
                Підставити розрахунок: {calculatedPrice} грн
              </button>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-2">
              <div>
                <label className={labelCls}>Контактний телефон</label>
                <PhoneInput required value={formData.contactPhone} onChange={(contactPhone) => setFormData((f) => ({ ...f, contactPhone }))} className={inputCls} />
                <p className="text-zinc-500 text-xs mt-1">Перевізник побачить номер після підтвердження замовлення.</p>
              </div>
              <div>
                <label className={labelCls}>Коментар</label>
                <input type="text" placeholder="Завантаження з 8:00, є рампа" value={formData.notes} onChange={set("notes")} className={inputCls} />
              </div>
            </div>
          </div>

          {error && <p className="text-red-500 text-center">{error}</p>}

          <button type="submit" disabled={sending} className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold py-4 rounded-xl transition-all shadow-[0_0_20px_rgba(37,99,235,0.3)]">
            {sending ? (editId ? "Зберігаємо..." : "Публікуємо...") : editId ? "Зберегти зміни" : "Опублікувати вантаж"}
          </button>
        </form>
      </div>
    </div>
  );
}
