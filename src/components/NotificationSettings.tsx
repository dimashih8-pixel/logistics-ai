"use client";
import { useEffect, useState } from "react";

type Prefs = { cargo: boolean; offer: boolean; price: boolean; quiet: boolean; quietFrom: number; quietTo: number };

// Що надсилати в Telegram і тихі години
export function NotificationSettings({ role }: { role: string }) {
  const [p, setP] = useState<Prefs | null>(null);
  const [saved, setSaved] = useState("");

  useEffect(() => {
    fetch("/api/me/notifications").then((r) => (r.ok ? r.json() : null)).then(setP).catch(() => {});
  }, []);
  if (!p || role === "ADMIN") return null;

  const save = async (next: Prefs) => {
    setP(next);
    setSaved("");
    const res = await fetch("/api/me/notifications", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
    setSaved(res.ok ? "✅ Збережено" : "⚠️ Не вдалося зберегти");
  };

  const Toggle = ({ k, label, hint }: { k: "cargo" | "offer" | "price" | "quiet"; label: string; hint?: string }) => (
    <label className="flex items-start gap-3 py-2 cursor-pointer">
      <input type="checkbox" checked={p[k]} onChange={(e) => save({ ...p, [k]: e.target.checked })} className="mt-1 w-5 h-5 accent-blue-600" />
      <span>
        <span className="text-white">{label}</span>
        {hint && <span className="block text-zinc-500 text-xs mt-0.5">{hint}</span>}
      </span>
    </label>
  );
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const sel = "bg-zinc-800 border border-zinc-700 rounded-lg px-2 py-1.5 text-white";

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 mb-6">
      <h2 className="text-xl font-bold mb-1">Сповіщення в Telegram</h2>
      <p className="text-zinc-500 text-xs mb-3">Етапи рейсу, «Вас обрали» і результат перевірки приходять завжди — вони важливі для угоди.</p>
      {role === "CARRIER" && <Toggle k="cargo" label="Нові вантажі поруч" hint="Вимкнете — вантажі будуть лише на сайті в «Сповіщеннях»." />}
      {role === "CUSTOMER" && (
        <>
          <Toggle k="offer" label="Нові пропозиції на мої вантажі" />
          <Toggle k="price" label="Поради щодо ціни, якщо немає пропозицій" />
        </>
      )}
      <div className="border-t border-zinc-800 mt-2 pt-2">
        <Toggle k="quiet" label="Тихі години" hint={role === "CARRIER" ? "Вночі нові вантажі не приходять." : "Вночі поради щодо ціни не приходять, пропозиції — приходять."} />
        {p.quiet && (
          <div className="flex items-center gap-2 text-sm text-zinc-300 pl-8">
            з
            <select className={sel} value={p.quietFrom} onChange={(e) => save({ ...p, quietFrom: Number(e.target.value) })}>
              {hours.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
            </select>
            до
            <select className={sel} value={p.quietTo} onChange={(e) => save({ ...p, quietTo: Number(e.target.value) })}>
              {hours.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
            </select>
          </div>
        )}
      </div>
      {saved && <p className="text-sm mt-3">{saved}</p>}
    </div>
  );
}
