import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const carrierId = searchParams.get("carrierId");

    if (!carrierId) {
      return NextResponse.json({ error: "Не вказано ID перевізника" }, { status: 400 });
    }

    const vehicles = await prisma.vehicle.findMany({
      where: { carrierId },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(vehicles);
  } catch (error) {
    console.error("Помилка отримання машин:", error);
    return NextResponse.json({ error: "Помилка сервера" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const { carrierId, type, capacityKg, lengthM, widthM, heightM, volumeM3, plateNumber, currentCity, notes, hasGps } = await req.json();

    if (!carrierId || !type || !capacityKg) {
      return NextResponse.json({ error: "Заповніть обов'язкові поля" }, { status: 400 });
    }

    const vehicle = await prisma.vehicle.create({
      data: {
        carrierId,
        type,
        capacityKg: Number(capacityKg),
        lengthM: lengthM ? Number(lengthM) : null,
        widthM: widthM ? Number(widthM) : null,
        heightM: heightM ? Number(heightM) : null,
        volumeM3: volumeM3 ? Number(volumeM3) : null,
        plateNumber,
        currentCity,
        notes,
        hasGps: Boolean(hasGps),
        status: "ACTIVE",
      },
    });

    return NextResponse.json({ message: "Машину додано", vehicle }, { status: 201 });
  } catch (error) {
    console.error("Помилка створення машини:", error);
    return NextResponse.json({ error: "Помилка сервера" }, { status: 500 });
  }
}
// Обновление статуса машины (На ремонт / Активна)
export async function PATCH(req: Request) {
  try {
    const { vehicleId, status } = await req.json();

    if (!vehicleId || !status) {
      return NextResponse.json({ error: "Не вказано дані" }, { status: 400 });
    }

    const vehicle = await prisma.vehicle.update({
      where: { id: vehicleId },
      data: { status },
    });

    return NextResponse.json({ message: "Статус оновлено", vehicle });
  } catch (error) {
    return NextResponse.json({ error: "Помилка сервера" }, { status: 500 });
  }
}

// Удаление машины
export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const vehicleId = searchParams.get("id");

    if (!vehicleId) {
      return NextResponse.json({ error: "Не вказано ID" }, { status: 400 });
    }

    await prisma.vehicle.delete({
      where: { id: vehicleId },
    });

    return NextResponse.json({ message: "Машину видалено" });
  } catch (error) {
    return NextResponse.json({ error: "Помилка сервера" }, { status: 500 });
  }
}