import { NextResponse } from "next/server";
import { limit, clientIp } from "../../../lib/rateLimit";
import { prisma } from "../../../lib/db";
import bcrypt from "bcryptjs";
import { badRequest, validationError, serverError } from "../../../lib/api";
import { registerSchema } from "../../../lib/validation";
import { suggestEmailFix } from "../../../lib/emailTypos";
import { createToken } from "../../../lib/tokens";
import { sendEmail, verifyEmailLetter, appUrl } from "../../../lib/email";

export async function POST(req: Request) {
  try {
    const limited = await limit(`register:${clientIp(req)}`, 5, 3600, "Забагато реєстрацій з цієї мережі. Спробуйте за годину.");
    if (limited) return limited;
    const parsed = registerSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { email, password, name, phone, role } = parsed.data;

    // Описка в домені ("gmai.com") — листи не дійдуть, а на телефоні людина не зможе увійти
    const fix = suggestEmailFix(email);
    if (fix) {
      return NextResponse.json({ error: `Схоже, в email описка. Можливо, ви мали на увазі ${fix}?`, suggestion: fix }, { status: 400 });
    }

    const existingUser = await prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
    });
    if (existingUser) return badRequest("Користувач вже існує");

    // bcrypt з вартістю 12 — повільний хеш, стійкий до перебору
    const passwordHash = await bcrypt.hash(password, 12);

    const user = await prisma.user.create({
      // role уже проверена схемой: только CUSTOMER или CARRIER
      data: { email, passwordHash, name, phone, role, privacyAcceptedAt: new Date() },
    });

    // Лист для підтвердження email (посилання діє 24 години)
    const token = await createToken(user.id, "VERIFY_EMAIL", 24 * 3600_000);
    const letter = verifyEmailLetter(name, `${appUrl(req)}/uk/verify-email?token=${token}`);
    const mail = await sendEmail(email, letter.subject, letter.html, letter.text);

    return NextResponse.json(
      {
        message: "Успішно",
        user: { id: user.id, email: user.email },
        emailSent: mail.sent,
        emailError: mail.error,
      },
      { status: 201 }
    );
  } catch (error) {
    return serverError("Помилка реєстрації:", error);
  }
}
