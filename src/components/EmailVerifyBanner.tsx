"use client";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";

// Нагадування підтвердити email (для адміністратора не показуємо)
export function EmailVerifyBanner() {
  const { data: session } = useSession();
  const [status, setStatus] = useState<{ email: string; emailVerified: boolean } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const userId = session?.user?.id;

  useEffect(() => {
    if (!userId || session?.user?.role === "ADMIN") return;
    fetch("/api/auth/status")
      .then((r) => (r.ok ? r.json() : null))
      .then(setStatus)
      .catch(() => {});
  }, [userId, session?.user?.role]);

  if (!status || status.emailVerified) return null;

  const resend = async () => {
    setBusy(true);
    const res = await fetch("/api/auth/resend-verification", { method: "POST" });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    setNote(res.ok ? data.message : data.error || "Помилка");
  };

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-2xl bg-yellow-500/10 border border-yellow-500/40 backdrop-blur rounded-xl p-3 text-sm text-yellow-200 flex flex-col sm:flex-row sm:items-center gap-2 justify-between">
      <span>
        📧 Підтвердіть email <b>{status.email}</b> — посилання в листі від LOGISTICS AI.
        {note && <span className="block text-yellow-100 mt-1">{note}</span>}
      </span>
      <button disabled={busy} onClick={resend} className="shrink-0 px-3 py-1.5 rounded-lg bg-yellow-500 text-black font-bold disabled:opacity-50">
        {busy ? "Надсилаємо..." : "Надіслати ще раз"}
      </button>
    </div>
  );
}
