"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

type Msg = { role: "user" | "model"; text: string };

const GREETING: Msg = {
  role: "model",
  text: "Привіт! Я ШІ-помічник LOGISTICS AI 👋 Підкажу, як розмістити вантаж, знайти рейс, підключити Telegram чи що робити, якщо щось не виходить. Що вас цікавить?",
};
const QUICK = ["Як розмістити вантаж?", "Чому мені не приходять вантажі?", "Як підключити Telegram?", "Скільки це коштує?"];

// Шляхи /uk/... у відповіді робимо клікабельними
function Rich({ text }: { text: string }) {
  const parts = text.split(/(\/uk\/[a-z0-9\-/]*[a-z0-9\-])/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("/uk/") ? (
          <Link key={i} href={p} className="text-blue-300 underline break-all">{p}</Link>
        ) : (
          <Fragment key={i}>{p.replace(/\*\*/g, "")}</Fragment>
        )
      )}
    </>
  );
}

export function AiHelpWidget() {
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([GREETING]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const pathname = usePathname();
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/ai/help").then((r) => r.json()).then((d) => setEnabled(Boolean(d.enabled))).catch(() => {});
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs, busy, open]);

  if (!enabled) return null;

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    const next = [...msgs, { role: "user" as const, text: q }];
    setMsgs(next);
    setInput("");
    setBusy(true);
    try {
      const res = await fetch("/api/ai/help", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Привітання не надсилаємо — розмова для ШІ починається з питання
        body: JSON.stringify({ messages: next.slice(1), page: pathname }),
      });
      const d = await res.json().catch(() => ({}));
      setMsgs([...next, { role: "model", text: res.ok ? d.answer : `⚠️ ${d.error || "Помічник тимчасово недоступний"}` }]);
    } catch {
      setMsgs([...next, { role: "model", text: "⚠️ Немає зв'язку. Спробуйте ще раз." }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed right-4 bottom-24 sm:bottom-6 z-50 flex items-center gap-2 pl-3 pr-4 py-3 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-lg shadow-blue-900/50 transition"
          aria-label="Відкрити ШІ-помічника"
        >
          <span className="text-xl leading-none">🤖</span>
          <span className="hidden sm:inline">Помічник</span>
        </button>
      )}

      {open && (
        <div className="fixed z-50 inset-x-2 bottom-2 top-20 sm:inset-auto sm:right-6 sm:bottom-6 sm:w-[380px] sm:h-[560px] flex flex-col rounded-2xl border border-zinc-700 bg-zinc-900/95 backdrop-blur shadow-2xl">
          <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800">
            <div>
              <p className="text-white font-bold">🤖 ШІ-помічник</p>
              <p className="text-zinc-500 text-xs">Відповідає про роботу біржі</p>
            </div>
            <button onClick={() => setOpen(false)} className="text-zinc-400 hover:text-white text-2xl leading-none px-2" aria-label="Закрити">×</button>
          </div>

          <div ref={listRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
            {msgs.map((m, i) => (
              <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
                <div
                  className={`max-w-[85%] whitespace-pre-wrap text-sm leading-relaxed rounded-2xl px-3 py-2 ${
                    m.role === "user" ? "bg-blue-600 text-white rounded-br-sm" : "bg-zinc-800 text-zinc-100 rounded-bl-sm"
                  }`}
                >
                  {m.role === "model" ? <Rich text={m.text} /> : m.text}
                </div>
              </div>
            ))}
            {msgs.length === 1 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {QUICK.map((q) => (
                  <button key={q} onClick={() => send(q)} className="text-xs px-3 py-1.5 rounded-full border border-zinc-600 text-zinc-300 hover:bg-zinc-800 transition">
                    {q}
                  </button>
                ))}
              </div>
            )}
            {busy && <div className="text-zinc-400 text-sm px-1">Помічник друкує…</div>}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="flex gap-2 p-3 border-t border-zinc-800"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={1000}
              placeholder="Ваше питання…"
              className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-white text-sm outline-none focus:border-blue-500"
            />
            <button type="submit" disabled={busy || !input.trim()} className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold transition">
              ➤
            </button>
          </form>
          <p className="text-[10px] text-zinc-500 text-center pb-2 px-3">
            ШІ може помилятися. Підтримка: <Link href="/uk/support" className="underline">/uk/support</Link>
          </p>
        </div>
      )}
    </>
  );
}
