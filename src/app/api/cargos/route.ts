import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";
import {
  getCurrentUser, unauthorized, forbidden, validationError, serverError,
} from "../../../lib/api";
import { cargoCreateSchema } from "../../../lib/validation";
import { notifyMatchingCarriers } from "../../../lib/matching";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const customerId = searchParams.get("customerId");
    const user = await getCurrentUser();

    // "Мои грузы" — только свои
    if (customerId) {
      if (!user) return unauthorized();
      if (customerId !== user.id) return forbidden();

      const cargos = await prisma.cargo.findMany({
        where: { customerId: user.id },
        orderBy: { createdAt: "desc" },
        include: { customer: { select: { name: true } } },
      });
      return NextResponse.json(cargos);
    }

    // Публичная биржа: только опубликованные грузы
    const cargos = await prisma.cargo.findMany({
      where: { status: "PUBLISHED" },
      orderBy: { createdAt: "desc" },
      include: { customer: { select: { name: true } } },
    });

    // Гостям не отдаём цену и телефон — раньше они скрывались только в интерфейсе
    if (!user) {
      return NextResponse.json(
        cargos.map(({ priceOffered, pricePerKm, contactPhone, ...rest }) => ({
          ...rest,
          priceOffered: null,
          pricePerKm: null,
          contactPhone: null,
        }))
      );
    }

    return NextResponse.json(cargos);
  } catch (error) {
    return serverError("Ошибка получения грузов:", error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    if (user.role !== "CUSTOMER") return forbidden("Створювати вантажі можуть лише замовники");

    const parsed = cargoCreateSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const d = parsed.data;

    const cargo = await prisma.cargo.create({
      data: {
        customerId: user.id, // из сессии, а не из запроса
        fromCity: d.fromCity,
        toCity: d.toCity,
        title: d.title,
        weightKg: d.weightKg,
        volumeM3: d.volumeM3 ?? null,
        lengthM: d.lengthM ?? null,
        widthM: d.widthM ?? null,
        heightM: d.heightM ?? null,
        bodyType: d.bodyType,
        distanceKm: d.distanceKm !== undefined ? Math.round(d.distanceKm) : null,
        pricePerKm: d.pricePerKm ?? null,
        // В базе Int, а с формы может прийти дробное (км × грн/км)
        priceOffered: d.priceOffered !== undefined ? Math.round(d.priceOffered) : null,
        loadingDate: d.loadingDate,
        notes: d.notes,
        contactPhone: d.contactPhone,
      },
    });

    // AI-диспетчер: ошибка подбора не должна ломать создание груза
    try {
      const count = await notifyMatchingCarriers(cargo);
      console.log(`AI-Диспетчер: уведомлено ${count} перевозчиков по грузу ${cargo.id}`);
    } catch (matchError) {
      console.error("Ошибка AI-диспетчера (не критично):", matchError);
    }

    return NextResponse.json({ message: "Вантаж створено", cargo }, { status: 201 });
  } catch (error) {
    return serverError("ОШИБКА СОЗДАНИЯ ГРУЗА:", error);
  }
}
