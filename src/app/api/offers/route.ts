import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";
import {
  getCurrentUser, unauthorized, forbidden, notFound, badRequest, conflict,
  validationError, serverError,
} from "../../../lib/api";
import { offerCreateSchema } from "../../../lib/validation";

export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const { searchParams } = new URL(req.url);
    const cargoId = searchParams.get("cargoId");
    const carrierId = searchParams.get("carrierId");

    if (cargoId) {
      // Предложения по грузу видит только владелец груза
      const cargo = await prisma.cargo.findUnique({ where: { id: cargoId }, select: { customerId: true } });
      if (!cargo) return notFound();
      if (cargo.customerId !== user.id) return forbidden();

      const offers = await prisma.offer.findMany({
        where: { cargoId },
        include: { vehicle: true },
        orderBy: { price: "asc" },
      });
      return NextResponse.json(offers);
    }

    if (carrierId) {
      // Перевозчик видит только свои предложения
      if (carrierId !== user.id) return forbidden();

      const offers = await prisma.offer.findMany({
        where: { carrierId: user.id },
        include: {
          cargo: { include: { customer: { select: { name: true, phone: true } } } },
          vehicle: true,
        },
        orderBy: { createdAt: "desc" },
      });
      return NextResponse.json(offers);
    }

    return badRequest("Не вказано параметри");
  } catch (error) {
    return serverError("Помилка отримання пропозицій:", error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    if (user.role !== "CARRIER") return forbidden("Пропозиції можуть надсилати лише перевізники");

    const parsed = offerCreateSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { cargoId, vehicleId, price } = parsed.data;

    const [cargo, vehicle] = await Promise.all([
      prisma.cargo.findUnique({ where: { id: cargoId }, select: { status: true, customerId: true } }),
      prisma.vehicle.findUnique({ where: { id: vehicleId } }),
    ]);

    if (!cargo) return notFound("Вантаж не знайдено");
    if (cargo.status !== "PUBLISHED") return conflict("Вантаж вже не приймає пропозиції");
    if (cargo.customerId === user.id) return forbidden("Не можна робити пропозицію на свій вантаж");
    if (!vehicle || vehicle.carrierId !== user.id) return forbidden("Це не ваша машина");
    if (!vehicle.isAvailable || vehicle.status !== "ACTIVE") return conflict("Машина зайнята або на ремонті");

    // Повторная ставка того же перевозчика по тому же грузу — обновляем цену, а не плодим дубли
    const existing = await prisma.offer.findFirst({
      where: { cargoId, carrierId: user.id, status: "pending" },
    });

    const offer = existing
      ? await prisma.offer.update({ where: { id: existing.id }, data: { price, vehicleId } })
      : await prisma.offer.create({ data: { cargoId, carrierId: user.id, vehicleId, price } });

    return NextResponse.json(
      { message: existing ? "Пропозицію оновлено" : "Пропозицію створено", offer },
      { status: existing ? 200 : 201 }
    );
  } catch (error) {
    return serverError("Помилка створення пропозиції:", error);
  }
}
