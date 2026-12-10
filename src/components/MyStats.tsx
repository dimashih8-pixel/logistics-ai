"use client";
import { useEffect, useState } from "react";

// Особиста статистика в кабінеті: справжні цифри з замовлень
export function MyStats() {
  const [s, setS] = useState<any>(null);
  useEffect(() => {
    fetch("/api/me/stats").then((r) => (r.ok ? r.json() : null)).then(setS).catch(() => {});
  }, []);
  if (!s || s.role === "ADMIN") return null;

  const money = (n: number) => `${Number(n || 0).toLocaleString("uk-UA")} грн`;
  const month = new Date().toLocaleDateString("uk-UA", { month: "long", timeZone: "Europe/Kyiv" });
  const rating = s.ratingCount ? `${s.rating.toFixed(1)} ★ (${s.ratingCount})` : "—";

  const items: [string, string, string?][] =
    s.role === "CARRIER"
      ? [
          [money(s.earnedMonth), `заробіток за ${month}`, "text-marking"],
          [String(s.tripsMonth), `рейсів за ${month}`],
          [String(s.trips), "рейсів усього"],
          [`${Number(s.km).toLocaleString("uk-UA")} км`, "проїхано з вантажем"],
          [rating, "рейтинг"],
        ]
      : [
          [String(s.deliveredMonth), `перевезень за ${month}`, "text-marking"],
          [money(s.spentMonth), `витрачено за ${month}`],
          [String(s.delivered), "перевезень усього"],
          [s.avgPerKm ? `${s.avgPerKm} грн/км` : "—", "середня ціна"],
          [rating, "рейтинг"],
        ];

  // Новачок — без нулів, з підказкою
  const empty = s.role === "CARRIER" ? s.trips === 0 && s.active === 0 : s.published === 0;
  if (empty) {
    return (
      <div className="mb-8 p-4 rounded-2xl border border-zinc-800 bg-zinc-900/70 text-sm text-zinc-300">
        📊 Тут з'явиться ваша статистика: {s.role === "CARRIER" ? "рейси, заробіток і рейтинг" : "перевезення, витрати і середня ціна"} — після першого
        {s.role === "CARRIER" ? " рейсу." : " вантажу."}
      </div>
    );
  }

  return (
    <div className="mb-8 grid grid-cols-2 md:grid-cols-5 gap-2">
      {items.map(([value, label, color]) => (
        <div key={label} className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
          <p className={`font-display text-xl md:text-2xl font-bold ${color || "text-white"}`}>{value}</p>
          <p className="text-xs text-zinc-400 mt-1">{label}</p>
        </div>
      ))}
    </div>
  );
}
