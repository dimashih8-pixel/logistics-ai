import { NextResponse } from "next/server";
import { prisma } from "../../../../../lib/db";
import { getCurrentUser, unauthorized, forbidden, notFound, conflict, badRequest, serverError } from "../../../../../lib/api";
import { dispatchCargo } from "../../../../../lib/matching";
import { kyivDayStart } from "../../../../../lib/archive";
import { riskSet, setCargoRisk } from "../../../../../lib/cargoRisk";

// Повернути вантаж з архіву на біржу з новою датою завантаження
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const { id } = await params;

    const body = await req.json().catch(() => ({}));
    const date = typeof body.loadingDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.loadingDate) ? new Date(body.loadingDate) : null;
    if (!date || Number.isNaN(date.getTime())) return badRequest("Вкажіть нову дату завантаження");
    if (date < new Date(kyivDayStart().getTime() - 3 * 3600_000)) return badRequest("Дата не може бути в минулому");

    const cargo = await prisma.cargo.findUnique({ where: { id }, include: { order: { select: { id: true, status: true } } } });
    if (!cargo) return notFound();
    if (cargo.customerId !== user.id) return forbidden();

    // Перевезення зірвалося (замовлення скасовано) — публікуємо копію вантажу з новою датою,
    // а скасоване замовлення лишається в історії
    if (cargo.order?.status === "CANCELLED") {
      const {
        id: _id, order: _order, createdAt: _c, updatedAt: _u, status: _s,
        dispatchRadiusKm: _r, dispatchedAt: _d, loadingDate: _l, ...rest
      } = cargo;
      const copy = await prisma.cargo.create({ data: { ...rest, loadingDate: date, status: "PUBLISHED" } });
      if ((await riskSet([id])).has(id)) await setCargoRisk(copy.id, true).catch(() => {});
      const result = await dispatchCargo(copy.id).catch(() => ({ notified: 0 }));
      return NextResponse.json({ message: "Вантаж знову на біржі", cargoId: copy.id, notified: result.notified });
    }
    if (cargo.order) return conflict("По цьому вантажу вже є замовлення");
    if (cargo.status !== "CANCELLED") return conflict("Вантаж і так на біржі");

    await prisma.$transaction([
      // Старі сповіщення прибираємо — перевізники отримають вантаж знову
      prisma.cargoNotification.deleteMany({ where: { cargoId: id } }),
      prisma.cargo.update({
        where: { id },
        data: { status: "PUBLISHED", loadingDate: date, dispatchRadiusKm: null, dispatchedAt: null },
      }),
    ]);
    const result = await dispatchCargo(id).catch(() => ({ notified: 0 }));
    return NextResponse.json({ message: "Вантаж знову на біржі", notified: result.notified });
  } catch (error) {
    return serverError("Продовження вантажу:", error);
  }
}
