"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

const Stars = ({ value }: { value: number }) => (
  <span className="text-yellow-400">{"★".repeat(value)}<span className="text-zinc-600">{"★".repeat(5 - value)}</span></span>
);

export default function UserProfilePage() {
  const { id } = useParams();
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) return;
    fetch(`/api/users/${id}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (res.ok) setUser(data);
        else setError(res.status === 401 ? "Увійдіть, щоб переглядати профілі." : data.error || "Профіль не знайдено");
      })
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">Завантаження...</div>;
  if (!user) return <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">{error}</div>;

  const s = user.stats;
  const isCarrier = user.role === "CARRIER";
  const tiles = isCarrier
    ? [
        ["Завершено перевезень", s.completedOrders],
        ["Зривів з його вини", s.cancelledOrders],
        ["Запізнень", s.lateOrders],
        ["Підтверджених скарг", s.confirmedComplaints],
      ]
    : [
        ["Завершених замовлень", s.completedAsCustomer],
        ["Підтверджених скарг", s.confirmedComplaints],
      ];

  return (
    <div className="min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-3xl mx-auto space-y-6">
        <button onClick={() => router.back()} className="text-zinc-400 hover:text-white">← Назад</button>

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
          <div className="flex flex-wrap items-center gap-3 mb-2">
            <h1 className="text-3xl font-bold text-white">{user.name}</h1>
            <span className="px-2 py-1 bg-blue-600 rounded text-xs text-white">{isCarrier ? "Перевізник" : "Замовник"}</span>
            {user.isVerified ? (
              <span className="px-2 py-1 bg-green-600/20 text-green-400 rounded text-xs font-bold">✅ Перевірений</span>
            ) : (
              <span className="px-2 py-1 bg-zinc-800 text-zinc-400 rounded text-xs">Документи не перевірено</span>
            )}
          </div>
          <p className="text-zinc-300">
            {user.ratingCount > 0 ? (
              <>
                <span className="text-yellow-400 text-xl font-bold">★ {user.rating.toFixed(1)}</span>{" "}
                <span className="text-zinc-400">· {user.ratingCount} відгуків</span>
              </>
            ) : (
              <span className="text-zinc-400">Відгуків ще немає</span>
            )}
          </p>
          <p className="text-zinc-500 text-sm mt-1">На платформі з {new Date(user.createdAt).toLocaleDateString("uk-UA")}</p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5">
            {tiles.map(([label, value]) => (
              <div key={label as string} className="bg-zinc-800/60 rounded-xl p-3">
                <p className={`text-2xl font-bold ${label === "Підтверджених скарг" && value ? "text-red-400" : "text-white"}`}>{value}</p>
                <p className="text-zinc-400 text-xs">{label}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
          <h2 className="text-xl font-bold text-white mb-4">Відгуки</h2>
          {user.reviews.length === 0 ? (
            <p className="text-zinc-500">Відгуків поки немає.</p>
          ) : (
            <ul className="space-y-4">
              {user.reviews.map((r: any) => (
                <li key={r.id} className="border-b border-zinc-800 last:border-0 pb-4 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Stars value={r.rating} />
                    <span className="text-white font-bold">{r.author?.name}</span>
                    <span className="text-zinc-500">
                      · {r.order?.cargo ? `${r.order.cargo.fromCity} → ${r.order.cargo.toCity}` : ""} · {new Date(r.createdAt).toLocaleDateString("uk-UA")}
                    </span>
                    {r.disputed && <span className="text-yellow-400 text-xs">оскаржується</span>}
                  </div>
                  {r.text && <p className="text-zinc-300 mt-1">{r.text}</p>}
                </li>
              ))}
            </ul>
          )}
          <p className="text-zinc-600 text-xs mt-4">
            Відгуки залишають лише учасники завершених замовлень на платформі — по одному від кожної сторони.
            {user.isMe && " Оскаржити відгук про себе можна на сторінці відповідного замовлення."}
          </p>
        </div>
      </div>
    </div>
  );
}
