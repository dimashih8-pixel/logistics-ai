import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");

    if (!userId) return NextResponse.json({ error: "Не вказано ID" }, { status: 400 });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { isOnline: true },
    });

    return NextResponse.json({ isOnline: user?.isOnline || false });
  } catch (error) {
    return NextResponse.json({ error: "Помилка" }, { status: 500 });
  }
}