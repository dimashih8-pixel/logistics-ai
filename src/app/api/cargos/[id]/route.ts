import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";
import {
  getCurrentUser, unauthorized, forbidden, notFound, conflict, serverError,
} from "../../../../lib/api";
import { riskSet, setCargoRisk } from "../../../../lib/cargoRisk";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();

    const cargo = await prisma.cargo.findUnique({
      where: { id },
      include: {
        customer: { select: { name: true } },
        order: { select: { id: true, status: true, carrierId: true } },
        _count: { select: { notifications: true } },
      },
    });
    if (!cargo) return notFound();
    const riskZone = (await riskSet([cargo.id])).has(cargo.id);

    const isOwner = user?.id === cargo.customerId;
    if (isOwner) return NextResponse.json({ ...cargo, riskZone });

    // Неопубліковані вантажі бачить лише власник
    if (cargo.status !== "PUBLISHED") return notFound();

    // Іншим — без телефону (він відкривається після підтвердження) і без даних замовлення
    const { contactPhone, order, _count, ...rest } = cargo;
    if (!user) return NextResponse.json({ ...rest, riskZone, contactPhone: null, priceOffered: null, pricePerKm: null });
    return NextResponse.json({ ...rest, riskZone, contactPhone: null });
  } catch (error) {
    return serverError("Ошибка получения груза:", error);
  }
}

// Удаление груза — только владелец и только пока по нему нет заказа
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const { id } = await params;
    const cargo = await prisma.cargo.findUnique({
      where: { id },
      select: { customerId: true, order: { select: { id: true } } },
    });
    if (!cargo) return notFound();
    if (cargo.customerId !== user.id) return forbidden();
    if (cargo.order) return conflict("По цьому вантажу вже є замовлення, видалити не можна");

    await prisma.$transaction([
      prisma.offer.deleteMany({ where: { cargoId: id } }),
      prisma.cargoNotification.deleteMany({ where: { cargoId: id } }),
      prisma.cargo.delete({ where: { id } }),
    ]);
    await setCargoRisk(id, false).catch(() => {});

    return NextResponse.json({ message: "Вантаж видалено" });
  } catch (error) {
    return serverError("Ошибка удаления груза:", error);
  }
}
