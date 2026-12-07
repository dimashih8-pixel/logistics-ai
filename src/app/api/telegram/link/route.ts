import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";
import { getCurrentUser, unauthorized, serverError } from "../../../../lib/api";
import { createToken } from "../../../../lib/tokens";
import { botUsername } from "../../../../lib/telegramBot";
import { telegramConfigured } from "../../../../lib/telegram";

// Стан підключення для кабінету
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const u = await prisma.user.findUnique({
      where: { id: user.id },
      select: { telegramChatId: true, telegramName: true },
    });
    return NextResponse.json({
      enabled: telegramConfigured(),
      linked: Boolean(u?.telegramChatId),
      name: u?.telegramName ?? null,
    });
  } catch (error) {
    return serverError("Telegram стан:", error);
  }
}

// Одноразове посилання t.me/<бот>?start=<токен>, діє 15 хвилин
export async function POST() {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    if (!telegramConfigured()) return NextResponse.json({ error: "Telegram-бот ще не підключено" }, { status: 503 });
    const name = await botUsername();
    if (!name) return NextResponse.json({ error: "Бот не відповідає. Спробуйте пізніше" }, { status: 502 });
    const token = await createToken(user.id, "TELEGRAM_LINK", 15 * 60 * 1000);
    return NextResponse.json({ url: `https://t.me/${name}?start=${token}` });
  } catch (error) {
    return serverError("Telegram посилання:", error);
  }
}

// Відключити сповіщення
export async function DELETE() {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    await prisma.user.update({
      where: { id: user.id },
      data: { telegramChatId: null, telegramName: null, telegramLinkedAt: null },
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return serverError("Telegram відключення:", error);
  }
}
