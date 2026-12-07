import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";
import { getCurrentUser, unauthorized, serverError } from "../../../../lib/api";

// Чи підтверджено email поточного користувача (для банера на сайті)
export async function GET() {
  try {
    const me = await getCurrentUser();
    if (!me) return unauthorized();
    const user = await prisma.user.findUnique({ where: { id: me.id }, select: { email: true, emailVerified: true } });
    return NextResponse.json({ email: user?.email, emailVerified: Boolean(user?.emailVerified) });
  } catch (e) {
    return serverError("auth status:", e);
  }
}
