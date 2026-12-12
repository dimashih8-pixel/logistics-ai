"use client";
import { useEffect, useState } from "react";
import { isValidEdrpou, isValidRnokpp } from "../lib/taxCodes";

type Req = { kind: string; code: string; legalName: string; status: string; adminNote: string | null } | null;

// Блок у кабінеті: пройти перевірку і отримати значок «Перевірений»
export function VerificationCard() {
  const [state, setState] = useState<{ isVerified: boolean; request: Req } | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ kind: "FOP", code: "", legalName: "", comment: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = () => fetch("/api/verification").then((r) => (r.ok ? r.json() : null)).then(setState).catch(() => {});
  useEffect(() => {
    load();
  }, []);

  if (!state) return null;
  if (state.isVerified) {
    return (
      <div className="mb-8 p-4 rounded-2xl border border-green-500/40 bg-green-500/10 text-green-300 font-bold">
        ✅ Ваш акаунт перевірено — біля вашого імені показується значок «Перевірений».
      </div>
    );
  }

  const r = state.request;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    const res = await fetch("/api/verification", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(d.error || "Не вдалося надіслати");
    setOpen(false);
    load();
  };

  const input = "w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 outline-none focus:border-blue-500";

  return (
    <div className="mb-8 p-5 rounded-2xl border border-emerald-500/30 bg-emerald-500/5">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex-1">
          <p className="text-white font-bold">🛡 Перевірка акаунта</p>
          {r?.status === "pending" ? (
            <p className="text-yellow-300 text-sm">⏳ Заявку надіслано — перевіряємо дані. Зазвичай до 1 доби. Результат прийде в Telegram.</p>
          ) : r?.status === "rejected" ? (
            <p className="text-red-300 text-sm">❌ Перевірку не пройдено: {r.adminNote}. Виправте дані й подайте ще раз.</p>
          ) : (
            <p className="text-zinc-400 text-sm">
              Перевірені користувачі отримують значок <b className="text-green-400">✅ Перевірений</b> — їм частіше довіряють і обирають.
            </p>
          )}
        </div>
        {r?.status !== "pending" && !open && (
          <button onClick={() => setOpen(true)} className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition">
            {r?.status === "rejected" ? "Подати знову" : "Пройти перевірку"}
          </button>
        )}
      </div>

      {open && (
        <form onSubmit={submit} className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            {[["FOP", "ФОП"], ["COMPANY", "Компанія (ТОВ тощо)"], ["PERSON", "Фізособа"]].map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setForm({ ...form, kind: k })}
                className={`px-4 py-2 rounded-xl border text-sm font-bold ${form.kind === k ? "bg-emerald-600 border-emerald-500 text-white" : "border-zinc-700 text-zinc-300"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            className={input}
            inputMode="numeric"
            required
            placeholder={form.kind === "COMPANY" ? "Код ЄДРПОУ (8 цифр)" : "ІПН / РНОКПП (10 цифр)"}
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value })}
          />
          {(() => {
            // Підказка одразу, щойно введено всі цифри: контрольна цифра не сходиться — описка
            const digits = form.code.replace(/\D/g, "");
            const company = form.kind === "COMPANY";
            if (digits.length !== (company ? 8 : 10)) return null;
            const ok = company ? isValidEdrpou(digits) : isValidRnokpp(digits);
            return ok ? null : (
              <p className="text-red-400 text-sm">⚠️ Такого {company ? "коду ЄДРПОУ" : "ІПН"} не існує — перевірте, чи немає описки.</p>
            );
          })()}
          <input
            className={input}
            required
            placeholder={form.kind === "COMPANY" ? "Назва компанії" : "Прізвище, ім'я, по батькові"}
            value={form.legalName}
            onChange={(e) => setForm({ ...form, legalName: e.target.value })}
          />
          <textarea
            className={`${input} resize-y`}
            rows={2}
            placeholder="Коментар (необов'язково): держномер машини, з якого часу працюєте тощо"
            value={form.comment}
            onChange={(e) => setForm({ ...form, comment: e.target.value })}
          />
          <p className="text-zinc-500 text-xs">
            Дані бачить лише адміністратор — для звірки з державними реєстрами. Ми можемо зателефонувати на номер з вашого профілю.
          </p>
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <div className="flex gap-2">
            <button disabled={busy} className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold">
              {busy ? "..." : "Надіслати на перевірку"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="px-5 py-3 rounded-xl border border-zinc-700 text-zinc-300">
              Скасувати
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
