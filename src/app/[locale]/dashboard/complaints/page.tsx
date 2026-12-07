"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

const TYPE: Record<string, string> = {
  ORDER_ISSUE: "Проблема із замовленням",
  FRAUD: "Підозра на шахрайство",
  REVIEW_DISPUTE: "Оскарження відгуку",
  OTHER: "Інше",
};
const STATUS: Record<string, [string, string]> = {
  OPEN: ["На розгляді", "bg-yellow-500/20 text-yellow-400"],
  CONFIRMED: ["Підтверджено", "bg-green-500/20 text-green-400"],
  REJECTED: ["Відхилено", "bg-zinc-700 text-zinc-300"],
};

export default function MyComplaintsPage() {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/complaints")
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setItems(Array.isArray(d) ? d : []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-2xl md:text-4xl font-bold text-white">Мої скарги</h1>
          <Link href="/uk/dashboard" className="text-zinc-400 hover:text-white">← Назад</Link>
        </div>

        {loading ? (
          <p className="text-zinc-400">Завантаження...</p>
        ) : items.length === 0 ? (
          <p className="text-zinc-400">Ви ще не подавали скарг. Поскаржитися можна на сторінці замовлення.</p>
        ) : (
          <div className="space-y-4">
            {items.map((c) => (
              <div key={c.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5">
                <div className="flex flex-wrap justify-between gap-2 mb-2">
                  <p className="text-white font-bold">{TYPE[c.type] || c.type} · на {c.targetUser?.name}</p>
                  <span className={`px-3 py-1 rounded-full text-xs font-bold ${STATUS[c.status]?.[1] ?? ""}`}>{STATUS[c.status]?.[0] ?? c.status}</span>
                </div>
                <p className="text-zinc-300 whitespace-pre-wrap">{c.text}</p>
                {c.adminNote && <p className="text-zinc-400 text-sm mt-2">Відповідь адміністратора: {c.adminNote}</p>}
                <div className="flex gap-4 mt-3 text-xs text-zinc-500">
                  <span>{new Date(c.createdAt).toLocaleString("uk-UA")}</span>
                  {c.orderId && <Link href={`/uk/dashboard/my-orders/${c.orderId}`} className="text-blue-400 hover:underline">Замовлення →</Link>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
