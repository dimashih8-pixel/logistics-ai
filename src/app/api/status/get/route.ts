import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";
import { getCurrentUser, unauthorized, serverError } from "../../../../lib/api";

export async function GET() {
  try {
    const me = await getCurrentUser();
    if (!me) return unauthorized();

    const user = await prisma.user.findUnique({
      where: { id: me.id },
      select: { isOnline: true },
    });

    return NextResponse.json({ isOnline: user?.isOnline || false });
  } catch (error) {
    return serverError("Помилка отримання статусу:", error);
  }
}
