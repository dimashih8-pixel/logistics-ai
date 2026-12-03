import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";

export async function POST(req: Request) {
  try {
    const { userId, isOnline } = await req.json();

    if (!userId) {
      return NextResponse.json({ error: "Не вказано ID" }, { status: 400 });
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: { isOnline: Boolean(isOnline) },
    });

    return NextResponse.json({ message: "Статус оновлено", isOnline: user.isOnline });
  } catch (error) {
    return NextResponse.json({ error: "Помилка сервера" }, { status: 500 });
  }
}