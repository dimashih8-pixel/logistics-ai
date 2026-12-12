import { NextResponse } from "next/server";
import { requireAdmin } from "../../../../lib/api";
import { appUrl, ensureTelegramSchema, tg, telegramConfigured } from "../../../../lib/telegram";

// Відкрити один раз після додавання змінних — бот почне отримувати повідомлення.
// Доступ: адміністратор сайту або власник, який знає TELEGRAM_WEBHOOK_SECRET (?key=...)
export async function GET(req: Request) {
  const key = new URL(req.url).searchParams.get("key");
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!(secret && key === secret)) {
    const { error } = await requireAdmin();
    if (error) return error;
  }
  if (!telegramConfigured()) return NextResponse.json({ ok: false, error: "Не задано TELEGRAM_BOT_TOKEN" });
  if (!process.env.TELEGRAM_WEBHOOK_SECRET) return NextResponse.json({ ok: false, error: "Не задано TELEGRAM_WEBHOOK_SECRET" });

  try {
    await ensureTelegramSchema();
  } catch (e) {
    console.error("Telegram: таблицю не створено", e);
    return NextResponse.json({ ok: false, error: "Не вдалося підготувати базу: " + String(e).slice(0, 300) });
  }

  const url = `${appUrl()}/api/telegram/webhook`;
  const hook = await tg("setWebhook", {
    url,
    secret_token: process.env.TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ["message", "edited_message", "callback_query"],
    drop_pending_updates: true,
  });
  await tg("setMyCommands", {
    commands: [
      { command: "online", description: "Я на лінії — надсилати вантажі" },
      { command: "offline", description: "Пауза — не надсилати" },
      { command: "stop", description: "Відключити бота від акаунта" },
      { command: "help", description: "Допомога і підтримка" },
    ],
  });
  // Опис бота: показується до натискання Start і в профілі бота
  await tg("setMyDescription", {
    description:
      "🚚 HAUVIX — українська вантажна біржа, яка працює на водія.\n\n" +
      "Водіям: напишіть або скажіть голосом «я в Полтаві, тент 20 т, вільний завтра» — бот підбере вантажі поруч. Сподобався — тисніть «Взяти».\n\n" +
      "Замовникам: пропозиції перевізників приходять сюди одразу.\n\n" +
      "Щоб почати — зареєструйтесь на сайті й натисніть «Підключити Telegram» у кабінеті.",
  });
  await tg("setMyShortDescription", {
    short_description: "Вантажі для водіїв і пропозиції для замовників — одразу в Telegram. Біржа HAUVIX 🇺🇦",
  });
  const me = await tg("getMe", {});
  return NextResponse.json({
    ok: Boolean(hook?.ok),
    bot: me?.ok ? `@${me.result.username}` : null,
    webhook: url,
    telegram: hook?.description ?? null,
  });
}
