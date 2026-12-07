import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";
import { getCurrentUser, unauthorized, forbidden, serverError } from "../../../lib/api";
import { findCargosForCarrier } from "../../../lib/matching";

// Перевозчик включает/выключает "онлайн" — только для себя
export async function POST(req: Request) {
  try {
    const me = await getCurrentUser();
    if (!me) return unauthorized();
    if (me.role !== "CARRIER") return forbidden("Статус онлайн — лише для перевізників");

    const { isOnline } = await req.json();

    const user = await prisma.user.update({
      where: { id: me.id },
      data: { isOnline: isOnline === true },
    });

    // Вийшов онлайн — одразу шукаємо для нього вантажі, що вже є на біржі
    let found = 0;
    if (user.isOnline) {
      found = await findCargosForCarrier(me.id).catch((e) => {
        console.error("findCargosForCarrier:", e);
        return 0;
      });
    }

    return NextResponse.json({ message: "Статус оновлено", isOnline: user.isOnline, found });
  } catch (error) {
    return serverError("Помилка оновлення статусу:", error);
  }
}
