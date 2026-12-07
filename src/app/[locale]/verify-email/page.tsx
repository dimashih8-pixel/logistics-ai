"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

export default function VerifyEmailPage() {
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token") || "";
    fetch("/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        setState(res.ok ? "ok" : "error");
        setMessage(res.ok ? "Email підтверджено. Дякуємо!" : data.error || "Посилання недійсне");
      })
      .catch(() => {
        setState("error");
        setMessage("Немає зв'язку з сервером");
      });
  }, []);

  return (
    <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
      <div className="bg-zinc-900 p-8 rounded-2xl border border-zinc-800 w-full max-w-md text-center space-y-4">
        <h1 className="text-2xl font-bold text-white">Підтвердження email</h1>
        {state === "loading" && <p className="text-zinc-400">Перевіряємо посилання...</p>}
        {state === "ok" && <p className="text-green-400 text-lg">✅ {message}</p>}
        {state === "error" && (
          <>
            <p className="text-red-400">{message}</p>
            <p className="text-zinc-500 text-sm">Увійдіть у кабінет — там можна надіслати новий лист.</p>
          </>
        )}
        {state !== "loading" && (
          <Link href="/uk/dashboard" className="inline-block bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-2 rounded-xl">
            До кабінету
          </Link>
        )}
      </div>
    </div>
  );
}
