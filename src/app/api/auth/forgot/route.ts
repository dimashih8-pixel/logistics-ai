import { NextResponse } from "next/server";
import { limit, clientIp } from "../../../../lib/rateLimit";
import { prisma } from "../../../../lib/db";
import { validationError, serverError } from "../../../../lib/api";
import { emailOnlySchema } from "../../../../lib/validation";
import { createToken, sentRecently } from "../../../../lib/tokens";
import { sendEmail, resetPasswordLetter, appUrl, emailConfigured } from "../../../../lib/email";

/**
 * «Забули пароль?» — лист із посиланням на 1 годину.
 * Відповідь завжди однакова, щоб не можна було дізнатися, чи зареєстрований такий email.
 */
export async function POST(req: Request) {
  try {
    const limited = await limit(`forgot:${clientIp(req)}`, 5, 900);
    if (limited) return limited;
    const parsed = emailOnlySchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);

    if (!emailConfigured()) {
      return NextResponse.json({ error: "Відновлення пароля тимчасово недоступне: надсилання листів ще не налаштовано." }, { status: 503 });
    }

    const user = await prisma.user.findFirst({
      where: { email: { equals: parsed.data.email, mode: "insensitive" } },
      select: { id: true, email: true, name: true, isBlocked: true },
    });

    if (user && !user.isBlocked && !(await sentRecently(user.id, "RESET_PASSWORD", 60_000))) {
      const token = await createToken(user.id, "RESET_PASSWORD", 3600_000);
      const letter = resetPasswordLetter(user.name ?? "", `${appUrl(req)}/uk/reset-password?token=${token}`);
      await sendEmail(user.email, letter.subject, letter.html, letter.text);
    }

    return NextResponse.json({
      message: "Якщо такий email зареєстрований, ми надіслали на нього лист із посиланням. Перевірте також папку «Спам».",
    });
  } catch (e) {
    return serverError("forgot:", e);
  }
}
