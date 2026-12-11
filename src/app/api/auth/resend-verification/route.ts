import { NextResponse } from "next/server";
import { limit, clientIp } from "../../../../lib/rateLimit";
import { prisma } from "../../../../lib/db";
import { getCurrentUser, unauthorized, conflict, serverError } from "../../../../lib/api";
import { createToken, sentRecently } from "../../../../lib/tokens";
import { sendEmail, verifyEmailLetter, appUrl } from "../../../../lib/email";

// Надіслати лист підтвердження ще раз (не частіше разу на хвилину)
export async function POST(req: Request) {
  try {
    const me = await getCurrentUser();
    if (!me) return unauthorized();
    const limited = await limit(`resend:${me.id}`, 5, 3600, "Забагато листів. Спробуйте за годину.");
    if (limited) return limited;

    const user = await prisma.user.findUnique({ where: { id: me.id }, select: { id: true, email: true, name: true, emailVerified: true } });
    if (!user) return unauthorized();
    if (user.emailVerified) return conflict("Email вже підтверджено");
    if (await sentRecently(user.id, "VERIFY_EMAIL", 60_000)) {
      return NextResponse.json({ error: "Лист щойно надіслано. Спробуйте через хвилину." }, { status: 429 });
    }

    const token = await createToken(user.id, "VERIFY_EMAIL", 24 * 3600_000);
    const letter = verifyEmailLetter(user.name ?? "", `${appUrl(req)}/uk/verify-email?token=${token}`);
    const mail = await sendEmail(user.email, letter.subject, letter.html, letter.text);
    if (!mail.sent) return NextResponse.json({ error: `Лист не надіслано: ${mail.error}` }, { status: 503 });

    return NextResponse.json({ message: `Лист надіслано на ${user.email}` });
  } catch (e) {
    return serverError("resend-verification:", e);
  }
}
