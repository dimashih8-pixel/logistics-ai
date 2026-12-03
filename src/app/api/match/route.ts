import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";

export async function POST(req: Request) {
  try {
    const { cargoId } = await req.json();

    if (!cargoId) {
      return NextResponse.json({ error: "Не вказано ID вантажу" }, { status: 400 });
    }

    // 1. Получаем данные о новом грузе
    const cargo = await prisma.cargo.findUnique({
      where: { id: cargoId },
    });

    if (!cargo) {
      return NextResponse.json({ error: "Вантаж не знайдено" }, { status: 404 });
    }

    // 2. Ищем всех водителей, которые ОНЛАЙН и у которых есть подходящая машина
    // Ищем по типу кузова и минимальной грузоподъемности
    const matchingVehicles = await prisma.vehicle.findMany({
      where: {
        isAvailable: true, // Машина свободна
        carrier: {
          isOnline: true, // Водитель онлайн
          role: "CARRIER",
        },
        type: cargo.bodyType, // Совпадает тип кузова
        capacityKg: { gte: cargo.weightKg }, // Грузоподъемность больше или равна весу груза
      },
      include: {
        carrier: true,
      },
    });

    // 3. Создаем уведомления для каждого подходящего водителя
    const notifications = await Promise.all(
      matchingVehicles.map(async (vehicle) => {
        // Простой скоринг: чем больше грузоподъемность (запас), тем лучше
        const score = vehicle.capacityKg - cargo.weightKg; 
        
        return prisma.cargoNotification.create({
          data: {
            cargoId: cargo.id,
            carrierId: vehicle.carrierId,
            score: score,
            status: "pending",
            expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000), // Уведомление живет 2 часа
          },
        });
      })
    );

    return NextResponse.json({ 
      message: `Знайдено ${notifications.length} перевізників`, 
      notifications 
    }, { status: 200 });

  } catch (error) {
    console.error("Помилка підбору:", error);
    return NextResponse.json({ error: "Помилка сервера" }, { status: 500 });
  }
}