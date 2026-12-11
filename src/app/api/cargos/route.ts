import { NextResponse } from "next/server";
import { limit, clientIp } from "../../../lib/rateLimit";
import { prisma } from "../../../lib/db";
import {
  getCurrentUser, unauthorized, forbidden, validationError, serverError, requireVerifiedEmail,
} from "../../../lib/api";
import { cargoCreateSchema } from "../../../lib/validation";
import { dispatchCargo, ensureCargoCoords, normalizeCargoCities } from "../../../lib/matching";
import { distanceBetween } from "../../../lib/geo";
import { archiveStaleCargos } from "../../../lib/archive";
import { createCargo } from "../../../lib/cargoCreate";
import { setCargoRisk, withRisk } from "../../../lib/cargoRisk";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const customerId = searchParams.get("customerId");
    const user = await getCurrentUser();

    // "Мои грузы" — только свои
    if (customerId) {
      if (!user) return unauthorized();
      if (customerId !== user.id) return forbidden();

      await archiveStaleCargos().catch((e) => console.error("archiveStaleCargos:", e));
      const cargos = await prisma.cargo.findMany({
        where: { customerId: user.id },
        orderBy: { createdAt: "desc" },
        include: { customer: { select: { name: true } }, order: { select: { id: true, status: true } } },
      });
      return NextResponse.json(await withRisk(cargos));
    }

    // Публичная биржа: только опубликованные грузы
    // Прострочені вантажі прибираємо перед показом (не частіше разу на 10 хв)
    await archiveStaleCargos().catch((e) => console.error("archiveStaleCargos:", e));
    const cargos = await prisma.cargo.findMany({
      where: { status: "PUBLISHED" },
      orderBy: { createdAt: "desc" },
      include: { customer: { select: { name: true } } },
    });

    // Телефон замовника відкривається лише після підтвердження замовлення (див. /api/orders/[id]).
    // Гостям також не віддаємо ціну.
    return NextResponse.json(
      (await withRisk(cargos)).map(({ contactPhone, ...rest }) =>
        user ? { ...rest, contactPhone: null } : { ...rest, contactPhone: null, priceOffered: null, pricePerKm: null }
      )
    );
  } catch (error) {
    return serverError("Ошибка получения грузов:", error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    if (user.role !== "CUSTOMER") return forbidden("Створювати вантажі можуть лише замовники");
    const limited = await limit(`cargo:${user.id}`, 30, 3600, "Забагато вантажів за годину. Зачекайте трохи.");
    if (limited) return limited;
    const notVerified = await requireVerifiedEmail(user.id);
    if (notVerified) return notVerified;

    const parsed = cargoCreateSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const d = parsed.data;

    const cargo = await createCargo(user.id, d);
    return NextResponse.json({ message: "Вантаж створено", cargo }, { status: 201 });
  } catch (error) {
    return serverError("ОШИБКА СОЗДАНИЯ ГРУЗА:", error);
  }
}
