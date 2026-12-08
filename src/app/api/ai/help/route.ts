import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { aiConfigured, geminiChat, AiError } from "../../../../lib/ai";
import { HELP_SYSTEM_PROMPT } from "../../../../lib/helpKnowledge";
import { getCurrentUser } from "../../../../lib/api";

export const maxDuration = 30;

// Захист безкоштовного ліміту Gemini: до 30 питань на годину з одного акаунта/IP
const LIMIT = 30;
const hits = new Map<string, number[]>();
function tooMany(id: string) {
  const now = Date.now();
  const recent = (hits.get(id) || []).filter((t) => now - t < 3600_000);
  if (recent.length >= LIMIT) return true;
  recent.push(now);
  hits.set(id, recent);
  return false;
}

export async function GET() {
  return NextResponse.json({ enabled: aiConfigured() });
}

export async function POST(req: Request) {
  if (!aiConfigured()) return NextResponse.json({ error: "Помічник ще не підключений" }, { status: 503 });

  const body = await req.json().catch(() => ({}));
  const raw: any[] = Array.isArray(body.messages) ? body.messages : [];
  // Останні 10 повідомлень, кожне до 1000 символів; розмова має закінчуватись питанням користувача
  const history = raw
    .filter((m) => (m?.role === "user" || m?.role === "model") && typeof m.text === "string" && m.text.trim())
    .slice(-10)
    .map((m) => ({ role: m.role as "user" | "model", text: String(m.text).slice(0, 1000) }));
  while (history.length && history[0].role !== "user") history.shift();
  if (!history.length || history[history.length - 1].role !== "user") {
    return NextResponse.json({ error: "Напишіть питання" }, { status: 400 });
  }

  const user = await getCurrentUser().catch(() => null);
  const h = await headers();
  const id = user?.id || h.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";
  if (tooMany(id)) return NextResponse.json({ error: "Забагато питань. Спробуйте за годину або напишіть у підтримку." }, { status: 429 });

  // Помічнику корисно знати, хто питає (без особистих даних)
  const who = user
    ? `\n\nКористувач увійшов як ${user.role === "CARRIER" ? "ПЕРЕВІЗНИК" : user.role === "CUSTOMER" ? "ЗАМОВНИК" : "АДМІНІСТРАТОР"}.`
    : "\n\nКористувач ще не увійшов (гість).";
  const page = typeof body.page === "string" ? `\nЗараз він на сторінці: ${body.page.slice(0, 100)}` : "";

  try {
    const answer = await geminiChat(HELP_SYSTEM_PROMPT + who + page, history);
    return NextResponse.json({ answer: answer || "Не зміг відповісти. Спробуйте переформулювати або напишіть у підтримку: dimashih8@gmail.com" });
  } catch (e) {
    console.error("ШІ-помічник:", e);
    const msg = e instanceof AiError ? e.userMessage : "Помічник тимчасово недоступний";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
