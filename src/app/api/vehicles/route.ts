import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";
import {
  getCurrentUser, unauthorized, forbidden, notFound, badRequest, conflict,
  validationError, serverError,
} from "../../../lib/api";
import { vehicleCreateSchema, vehicleStatusSchema } from "../../../lib/validation";

// Свои машины текущего перевозчика
export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const carrierId = new URL(req.url).searchParams.get("carrierId");
    if (carrierId && carrierId !== user.id) return forbidden();

    const vehicles = await prisma.vehicle.findMany({
      where: { carrierId: user.id },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(vehicles);
  } catch (error) {
    return serverError("Помилка отримання машин:", error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    if (user.role !== "CARRIER") return forbidden("Додавати машини можуть лише перевізники");

    const parsed = vehicleCreateSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const d = parsed.data;

    const vehicle = await prisma.vehicle.create({
      data: {
        carrierId: user.id,
        type: d.type,
        capacityKg: d.capacityKg,
        lengthM: d.lengthM ?? null,
        widthM: d.widthM ?? null,
        heightM: d.heightM ?? null,
        volumeM3: d.volumeM3 ?? null,
        plateNumber: d.plateNumber,
        currentCity: d.currentCity,
        notes: d.notes,
        hasGps: d.hasGps,
        status: "ACTIVE",
      },
    });

    return NextResponse.json({ message: "Машину додано", vehicle }, { status: 201 });
  } catch (error) {
    return serverError("Помилка створення машини:", error);
  }
}

// Обновление статуса машины (На ремонт / Активна) — только своей
export async function PATCH(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const parsed = vehicleStatusSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { vehicleId, status } = parsed.data;

    const result = await prisma.vehicle.updateMany({
      where: { id: vehicleId, carrierId: user.id },
      data: { status },
    });
    if (result.count === 0) return notFound("Машину не знайдено");

    return NextResponse.json({ message: "Статус оновлено" });
  } catch (error) {
    return serverError("Помилка оновлення машини:", error);
  }
}

// Удаление машины — только своей и только если она не в рейсе
export async function DELETE(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const vehicleId = new URL(req.url).searchParams.get("id");
    if (!vehicleId) return badRequest("Не вказано ID");

    const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
    if (!vehicle || vehicle.carrierId !== user.id) return notFound("Машину не знайдено");
    if (!vehicle.isAvailable) return conflict("Машина зараз у рейсі, видалити не можна");

    await prisma.$transaction([
      // Активные ставки этой машиной отзываем, историю предложений сохраняем без привязки к машине
      prisma.offer.updateMany({ where: { vehicleId, status: "pending" }, data: { status: "rejected" } }),
      prisma.offer.updateMany({ where: { vehicleId }, data: { vehicleId: null } }),
      prisma.cityFilter.deleteMany({ where: { profile: { vehicleId } } }),
      prisma.searchProfile.deleteMany({ where: { vehicleId } }),
      prisma.vehicle.delete({ where: { id: vehicleId } }),
    ]);

    return NextResponse.json({ message: "Машину видалено" });
  } catch (error) {
    return serverError("Помилка видалення машини:", error);
  }
}
