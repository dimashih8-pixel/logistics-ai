"use client";
import { useState } from "react";

const Stars = ({ value }: { value: number }) => (
  <span className="text-yellow-400">{"★".repeat(value)}<span className="text-zinc-600">{"★".repeat(5 - value)}</span></span>
);

/**
 * Відгуки за замовленням: форма після завершення, свій відгук, відгук про мене з оскарженням.
 */
export function OrderReviews({
  order,
  myId,
  onChanged,
}: {
  order: any;
  myId: string;
  onChanged: () => void;
}) {
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [disputeText, setDisputeText] = useState("");
  const [disputeOpen, setDisputeOpen] = useState(false);

  if (order.status !== "COMPLETED") return null;

  const mine = order.reviews?.find((r: any) => r.authorId === myId);
  const aboutMe = order.reviews?.find((r: any) => r.targetId === myId);
  const otherName = order.customerId === myId ? order.carrier.name : order.customer.name;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rating) return setError("Оберіть оцінку від 1 до 5");
    setBusy(true);
    setError("");
    const res = await fetch(`/api/orders/${order.id}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rating, text }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) onChanged();
    else setError(data.error || "Помилка");
  };

  const dispute = async () => {
    setBusy(true);
    setError("");
    const res = await fetch(`/api/reviews/${aboutMe.id}/dispute`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: disputeText }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) {
      setDisputeOpen(false);
      onChanged();
    } else setError(data.error || "Помилка");
  };

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 mb-6 space-y-5">
      <h2 className="text-xl font-bold text-blue-400">Відгуки</h2>

      {mine ? (
        <div>
          <p className="text-zinc-400 text-sm mb-1">Ваш відгук про {otherName}:</p>
          <p><Stars value={mine.rating} /> {mine.text && <span className="text-zinc-300 ml-2">{mine.text}</span>}</p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <p className="text-zinc-300">Оцініть співпрацю з {otherName}:</p>
          <div className="flex gap-1 text-3xl">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                type="button"
                key={n}
                onClick={() => setRating(n)}
                className={n <= rating ? "text-yellow-400" : "text-zinc-600 hover:text-zinc-400"}
                aria-label={`${n} з 5`}
              >
                ★
              </button>
            ))}
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={1000}
            rows={3}
            placeholder="Що сподобалось або що було не так (необов'язково)"
            className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none"
          />
          <button disabled={busy} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold px-5 py-2 rounded-xl">
            Залишити відгук
          </button>
          <p className="text-zinc-600 text-xs">Відгук залишається один раз і впливає на рейтинг. Змінити його потім не можна.</p>
        </form>
      )}

      {aboutMe && (
        <div className="border-t border-zinc-800 pt-4">
          <p className="text-zinc-400 text-sm mb-1">Відгук про вас:</p>
          <p><Stars value={aboutMe.rating} /> {aboutMe.text && <span className="text-zinc-300 ml-2">{aboutMe.text}</span>}</p>
          {aboutMe.disputed ? (
            <p className="text-yellow-400 text-sm mt-2">Оскаржується — чекає рішення адміністратора.</p>
          ) : !disputeOpen ? (
            <button onClick={() => setDisputeOpen(true)} className="text-sm text-zinc-400 hover:text-white underline mt-2">
              Оскаржити відгук
            </button>
          ) : (
            <div className="mt-3 space-y-2">
              <textarea
                value={disputeText}
                onChange={(e) => setDisputeText(e.target.value)}
                rows={3}
                maxLength={2000}
                placeholder="Поясніть, чому відгук несправедливий"
                className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 outline-none"
              />
              <div className="flex gap-2">
                <button disabled={busy} onClick={dispute} className="bg-yellow-600 hover:bg-yellow-700 disabled:opacity-50 text-white font-bold px-4 py-2 rounded-xl text-sm">
                  Надіслати на розгляд
                </button>
                <button onClick={() => setDisputeOpen(false)} className="px-4 py-2 text-zinc-400 text-sm">Скасувати</button>
              </div>
            </div>
          )}
        </div>
      )}

      {error && <p className="text-red-400 text-sm">{error}</p>}
    </div>
  );
}

/** Кнопка «Поскаржитися» на іншу сторону замовлення */
export function ComplaintButton({ orderId }: { orderId: string }) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState("ORDER_ISSUE");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const [error, setError] = useState("");

  const send = async () => {
    setBusy(true);
    setError("");
    const res = await fetch("/api/complaints", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId, type, text }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) {
      setResult(data.message);
      setOpen(false);
      setText("");
    } else setError(data.error || "Помилка");
  };

  return (
    <div className="mt-6">
      {result && <p className="text-green-400 text-sm mb-2">{result}</p>}
      {!open ? (
        <button onClick={() => setOpen(true)} className="text-sm text-zinc-500 hover:text-red-400 underline">
          Поскаржитися на іншу сторону
        </button>
      ) : (
        <div className="bg-zinc-900 border border-red-900/50 rounded-2xl p-5 space-y-3">
          <h3 className="text-white font-bold">Скарга</h3>
          <select value={type} onChange={(e) => setType(e.target.value)} className="p-2 bg-zinc-800 text-white rounded-lg border border-zinc-700">
            <option value="ORDER_ISSUE">Проблема із замовленням</option>
            <option value="FRAUD">Підозра на шахрайство</option>
            <option value="OTHER">Інше</option>
          </select>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            maxLength={2000}
            placeholder="Опишіть, що сталося"
            className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 outline-none"
          />
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <div className="flex gap-2">
            <button disabled={busy} onClick={send} className="bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold px-4 py-2 rounded-xl text-sm">
              Надіслати скаргу
            </button>
            <button onClick={() => setOpen(false)} className="px-4 py-2 text-zinc-400 text-sm">Скасувати</button>
          </div>
          <p className="text-zinc-600 text-xs">Скаргу розгляне адміністратор. Підтверджені скарги видно в показниках надійності.</p>
        </div>
      )}
    </div>
  );
}
