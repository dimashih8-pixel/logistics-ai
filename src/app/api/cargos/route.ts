import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const customerId = searchParams.get("customerId");

    // Создаем объект для поиска
    const whereClause: any = {};
    
    if (customerId) {
      whereClause.customerId = customerId;
    } else {
      whereClause.status = "PUBLISHED"; // Теперь TypeScript не будет ругаться
    }

    const cargos = await prisma.cargo.findMany({
      where: whereClause,
      orderBy: { createdAt: "desc" },
      include: { customer: { select: { name: true } } }
    });
    return NextResponse.json(cargos);
  } catch (error) {
    console.error("Ошибка получения грузов:", error);
    return NextResponse.json({ error: "Помилка отримання вантажів" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const { 
      customerId, fromCity, toCity, title, weightKg, volumeM3, 
      lengthM, widthM, heightM, bodyType, distanceKm, pricePerKm, 
      priceOffered, loadingDate, notes, contactPhone 
    } = await req.json();

    if (!customerId || !fromCity || !toCity || !title || !weightKg || !bodyType) {
      return NextResponse.json({ error: "Заповніть всі обов'язкові поля" }, { status: 400 });
    }

    // 1. Создаем груз
    const cargo = await prisma.cargo.create({
      data: {
        customerId,
        fromCity,
        toCity,
        title,
        weightKg: Number(weightKg),
        volumeM3: volumeM3 ? Number(volumeM3) : null,
        lengthM: lengthM ? Number(lengthM) : null,
        widthM: widthM ? Number(widthM) : null,
        heightM: heightM ? Number(heightM) : null,
        bodyType,
        distanceKm: distanceKm ? Number(distanceKm) : null,
        pricePerKm: pricePerKm ? Number(pricePerKm) : null,
        priceOffered: priceOffered ? Number(priceOffered) : null,
        loadingDate: new Date(loadingDate),
        notes,
        contactPhone,
      },
    });

    // 2. AI-ДИСПЕТЧЕР: Ищем подходящие машины прямо здесь
    try {
      const matchingVehicles = await prisma.vehicle.findMany({
        where: {
          isAvailable: true,
          status: "ACTIVE", // Только активные (не на ремонте)
          carrier: { isOnline: true, role: "CARRIER" },
          type: bodyType,
          capacityKg: { gte: Number(weightKg) },
        },
      });

      // Создаем уведомления
      for (const vehicle of matchingVehicles) {
        await prisma.cargoNotification.create({
          data: {
            cargoId: cargo.id,
            carrierId: vehicle.carrierId,
            status: "pending",
            expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000), // 2 часа
          },
        });
      }
      console.log(`AI-Диспетчер: найдено ${matchingVehicles.length} машин для груза ${cargo.id}`);
    } catch (matchError) {
      console.error("Ошибка AI-диспетчера (не критично):", matchError);
      // Не возвращаем ошибку, груз уже создан
    }

    return NextResponse.json({ message: "Вантаж створено", cargo }, { status: 201 });
  } catch (error) {
    console.error("ОШИБКА СОЗДАНИЯ ГРУЗА:", error); 
    return NextResponse.json({ error: "Помилка сервера" }, { status: 500 });
  }
}