import { NextResponse } from "next/server";
import { limit, clientIp } from "../../../../lib/rateLimit";
import bcrypt from "bcryptjs";
import { prisma } from "../../../../lib/db";
import { badRequest, validationError, serverError } from "../../../../lib/api";
import { resetPasswordSchema } from "../../../../lib/validation";
import { consumeToken } from "../../../../lib/tokens";

// Новий пароль за посиланням з листа. Старі сесії на всіх пристроях після цього не діють.
export async function POST(req: Request) {
  try {
    const limited = await limit(`reset:${clientIp(req)}`, 10, 900);
    if (limited) return limited;
    const parsed = resetPasswordSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);

    const result = await consumeToken(parsed.data.token, "RESET_PASSWORD");
    if ("error" in result) return badRequest(result.error);

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await prisma.user.findUnique({ where: { id: result.userId }, select: { emailVerified: true } });
    await prisma.$transaction([
      prisma.user.update({
        where: { id: result.userId },
        data: {
          passwordHash,
          passwordChangedAt: new Date(),
          failedLogins: 0,
          lockedUntil: null,
          // Людина відкрила лист — отже, email її
          ...(user?.emailVerified ? {} : { emailVerified: new Date() }),
        },
      }),
      // Інші невикористані посилання на відновлення більше не діють
      prisma.authToken.updateMany({
        where: { userId: result.userId, type: "RESET_PASSWORD", usedAt: null },
        data: { usedAt: new Date() },
      }),
    ]);

    return NextResponse.json({ message: "Пароль змінено. Увійдіть з новим паролем." });
  } catch (e) {
    return serverError("reset:", e);
  }
}
