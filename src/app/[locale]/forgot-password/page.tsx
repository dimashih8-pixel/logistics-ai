"use client";
import { useState } from "react";
import Link from "next/link";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/auth/forgot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) setSent(data.message);
    else setError(data.error || "Помилка");
  };

  return (
    <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
      <div className="bg-zinc-900 p-8 rounded-2xl border border-zinc-800 w-full max-w-md space-y-4">
        <h1 className="text-2xl font-bold text-white text-center">Відновлення пароля</h1>
        {sent ? (
          <p className="text-green-400 text-center">{sent}</p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <p className="text-zinc-400 text-sm">Вкажіть email, з яким ви реєструвалися. Ми надішлемо посилання для нового пароля.</p>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              className="w-full p-3 bg-zinc-800 text-white rounded-lg border border-zinc-700 focus:border-blue-500 outline-none"
            />
            {error && <p className="text-red-400 text-sm">{error}</p>}
            <button disabled={busy} className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold py-3 rounded-lg">
              {busy ? "Надсилаємо..." : "Надіслати посилання"}
            </button>
          </form>
        )}
        <p className="text-center">
          <Link href="/uk/login" className="text-blue-400 hover:underline text-sm">← Повернутися до входу</Link>
        </p>
      </div>
    </div>
  );
}
