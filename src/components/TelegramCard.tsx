"use client";
import { useEffect, useState } from "react";

// Підключення Telegram-сповіщень у кабінеті
export function TelegramCard({ isCustomer }: { isCustomer: boolean }) {
  const [state, setState] = useState<{ enabled: boolean; linked: boolean; name: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [waiting, setWaiting] = useState(false);

  const load = () =>
    fetch("/api/telegram/link")
      .then((r) => r.json())
      .then((d) => {
        if (typeof d.enabled === "boolean") setState(d);
        if (d.linked) setWaiting(false);
      })
      .catch(() => {});

  useEffect(() => {
    load();
  }, []);

  // Поки користувач у Telegram — перевіряємо, чи підключився
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(load, 3000);
    const stop = setTimeout(() => setWaiting(false), 5 * 60 * 1000);
    return () => {
      clearInterval(t);
      clearTimeout(stop);
    };
  }, [waiting]);

  if (!state?.enabled) return null;

  const connect = async () => {
    setError("");
    setBusy(true);
    const res = await fetch("/api/telegram/link", { method: "POST" });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok || !d.url) {
      setError(d.error || "Не вдалося створити посилання");
      return;
    }
    setWaiting(true);
    window.location.href = d.url;
  };

  const disconnect = async () => {
    setBusy(true);
    await fetch("/api/telegram/link", { method: "DELETE" });
    setBusy(false);
    load();
  };

  return (
    <div className="mb-8 p-5 rounded-2xl border border-sky-500/40 bg-sky-500/10 flex flex-col sm:flex-row sm:items-center gap-4">
      <div className="flex-1">
        <p className="text-white font-bold">✈️ Telegram-сповіщення</p>
        {state.linked ? (
          <p className="text-zinc-300 text-sm">
            Підключено{state.name ? ` (${state.name})` : ""}.{" "}
            {isCustomer ? "Пропозиції перевізників приходять у Telegram." : "Підібрані вантажі приходять у Telegram — їх можна брати однією кнопкою."}
          </p>
        ) : (
          <p className="text-zinc-400 text-sm">
            {isCustomer
              ? "Отримуйте пропозиції перевізників одразу в Telegram."
              : "Нові вантажі під вашу машину — одразу в Telegram, з кнопкою «Взяти»."}
          </p>
        )}
        {waiting && !state.linked && <p className="text-sky-300 text-sm mt-1">Натисніть «Start» у боті, потім поверніться сюди…</p>}
        {error && <p className="text-red-400 text-sm mt-1">{error}</p>}
      </div>
      {state.linked ? (
        <button onClick={disconnect} disabled={busy} className="px-5 py-2 rounded-xl border border-zinc-600 text-zinc-300 hover:bg-zinc-800 disabled:opacity-50 transition">
          Відключити
        </button>
      ) : (
        <button onClick={connect} disabled={busy} className="px-5 py-3 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-bold disabled:opacity-50 transition">
          {busy ? "..." : "Підключити Telegram"}
        </button>
      )}
    </div>
  );
}
