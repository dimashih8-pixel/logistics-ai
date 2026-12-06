import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";
import {
  getCurrentUser, unauthorized, forbidden, notFound, conflict, serverError,
} from "../../../../lib/api";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();

    const cargo = await prisma.cargo.findUnique({
      where: { id },
      // Раньше тут было customer: true — вместе с хешем пароля и email
      include: { customer: { select: { name: true } } },
    });
    if (!cargo) return notFound();

    const isOwner = user?.id === cargo.customerId;

    // Неопубликованный груз видит только владелец
    if (cargo.status !== "PUBLISHED" && !isOwner) return notFound();

    // Гостям — без цены и телефона
    if (!user) {
      return NextResponse.json({ ...cargo, priceOffered: null, pricePerKm: null, contactPhone: null });
    }

    return NextResponse.json(cargo);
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

    return NextResponse.json({ message: "Вантаж видалено" });
  } catch (error) {
    return serverError("Ошибка удаления груза:", error);
  }
}
