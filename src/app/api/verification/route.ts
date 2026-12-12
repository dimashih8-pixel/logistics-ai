import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";
import { getCurrentUser, unauthorized, badRequest, serverError } from "../../../lib/api";
import { ensureTelegramSchema } from "../../../lib/telegram";
import { getAlertsChat } from "../../../lib/alerts";
import { sendMessage, esc } from "../../../lib/telegram";
import { isValidEdrpou, isValidRnokpp } from "../../../lib/taxCodes";

const KINDS: Record<string, string> = { FOP: "ФОП", COMPANY: "Компанія (ТОВ тощо)", PERSON: "Фізособа" };

// Стан перевірки поточного користувача
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    await ensureTelegramSchema();
    const [u, request] = await Promise.all([
      prisma.user.findUnique({ where: { id: user.id }, select: { isVerified: true, verifiedNote: true } }),
      prisma.verificationRequest.findUnique({ where: { userId: user.id } }),
    ]);
    return NextResponse.json({ isVerified: Boolean(u?.isVerified), request });
  } catch (e) {
    return serverError("Перевірка: стан", e);
  }
}

// Подати (або повторно подати) заявку
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    if (user.role === "ADMIN") return badRequest("Адміністратору перевірка не потрібна");
    await ensureTelegramSchema();

    const b = await req.json().catch(() => ({}));
    const kind = String(b.kind || "");
    const code = String(b.code || "").replace(/\D/g, "");
    const legalName = String(b.legalName || "").trim().slice(0, 150);
    const comment = String(b.comment || "").trim().slice(0, 500) || null;

    if (!KINDS[kind]) return badRequest("Оберіть, хто ви: ФОП, компанія чи фізособа");
    if (kind === "COMPANY" && code.length !== 8) return badRequest("Код ЄДРПОУ — 8 цифр");
    if (kind !== "COMPANY" && code.length !== 10) return badRequest("ІПН (РНОКПП) — 10 цифр");
    // Контрольна цифра: вигаданий код або описка — одразу відмова, адміністратору не йде
    if (kind === "COMPANY" && !isValidEdrpou(code)) return badRequest("Такого коду ЄДРПОУ не існує — перевірте, чи немає описки");
    if (kind !== "COMPANY" && !isValidRnokpp(code)) return badRequest("Такого ІПН (РНОКПП) не існує — перевірте, чи немає описки");
    if (legalName.length < 3) return badRequest(kind === "COMPANY" ? "Вкажіть назву компанії" : "Вкажіть ПІБ");

    const u = await prisma.user.findUnique({ where: { id: user.id }, select: { isVerified: true } });
    if (u?.isVerified) return badRequest("Акаунт уже перевірено");

    const data = { kind, code, legalName, comment, status: "pending", adminNote: null, updatedAt: new Date() };
    const request = await prisma.verificationRequest.upsert({
      where: { userId: user.id },
      create: { userId: user.id, ...data },
      update: data,
    });

    // Адміну — в чат сповіщень
    const chat = await getAlertsChat().catch(() => null);
    if (chat) {
      await sendMessage(
        chat,
        `🛡 <b>Нова заявка на перевірку</b>\n${esc(user.name)} (${user.role === "CARRIER" ? "перевізник" : "замовник"})\n${KINDS[kind]}: ${esc(legalName)}, код ${code}\nПеревірте в адмінці → Користувачі.`
      ).catch(() => {});
    }
    return NextResponse.json({ request });
  } catch (e) {
    return serverError("Перевірка: заявка", e);
  }
}
