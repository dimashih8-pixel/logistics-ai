"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

export default function ResetPasswordPage() {
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get("token") || "");
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (password !== repeat) return setError("Паролі не збігаються");
    setBusy(true);
    const res = await fetch("/api/auth/reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) setDone(data.message);
    else setError(data.error || "Помилка");
  };

  return (
    <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
      <div className="bg-zinc-900 p-8 rounded-2xl border border-zinc-800 w-full max-w-md space-y-4">
        <h1 className="text-2xl font-bold text-white text-center">Новий пароль</h1>
        {done ? (
          <div className="text-center space-y-4">
            <p className="text-green-400">✅ {done}</p>
            <Link href="/uk/login" className="inline-block bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-2 rounded-xl">Увійти</Link>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <input
              type="password"
              required
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Новий пароль"
              className="w-full p-3 bg-zinc-800 text-white rounded-lg border border-zinc-700 focus:border-blue-500 outline-none"
            />
            <input
              type="password"
              required
              autoComplete="new-password"
              value={repeat}
              onChange={(e) => setRepeat(e.target.value)}
              placeholder="Повторіть пароль"
              className="w-full p-3 bg-zinc-800 text-white rounded-lg border border-zinc-700 focus:border-blue-500 outline-none"
            />
            <p className="text-zinc-500 text-xs">Щонайменше 8 символів, літери і цифри. Після зміни пароля вихід відбудеться на всіх пристроях.</p>
            {error && <p className="text-red-400 text-sm">{error}</p>}
            <button disabled={busy || !token} className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold py-3 rounded-lg">
              {busy ? "Зберігаємо..." : "Зберегти пароль"}
            </button>
            {!token && <p className="text-red-400 text-sm">У посиланні немає токена. Відкрийте посилання з листа ще раз.</p>}
          </form>
        )}
      </div>
    </div>
  );
}
