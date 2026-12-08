import { NextResponse } from "next/server";
import { handleUpdate } from "../../../../lib/telegramBot";
import { alertOwner } from "../../../../lib/alerts";

// ШІ + пошук вантажів можуть зайняти кілька секунд — даємо запас
export const maxDuration = 60;

// Сюди Telegram надсилає повідомлення боту. Без правильного секрету — відмова.
export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || req.headers.get("x-telegram-bot-api-secret-token") !== secret) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  try {
    await handleUpdate(await req.json());
  } catch (e) {
    console.error("Telegram webhook:", e);
    await alertOwner("Telegram-бот", e);
  }
  // Завжди 200 — інакше Telegram повторюватиме те саме повідомлення
  return NextResponse.json({ ok: true });
}
