import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";
import {
  getCurrentUser, unauthorized, forbidden, validationError, serverError, requireVerifiedEmail,
} from "../../../lib/api";
import { cargoCreateSchema } from "../../../lib/validation";
import { dispatchCargo, ensureCargoCoords, normalizeCargoCities } from "../../../lib/matching";
import { distanceBetween } from "../../../lib/geo";
import { archiveStaleCargos } from "../../../lib/archive";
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
    const notVerified = await requireVerifiedEmail(user.id);
    if (notVerified) return notVerified;

    const parsed = cargoCreateSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const d = parsed.data;

    const cargo = await prisma.cargo.create({
      data: {
        customerId: user.id, // из сессии, а не из запроса
        fromCity: d.fromCity,
        toCity: d.toCity,
        fromAddress: d.fromAddress,
        toAddress: d.toAddress,
        title: d.title,
        category: d.category,
        mode: d.mode,
        pallets: d.pallets ?? null,
        tempMin: d.tempMin ?? null,
        tempMax: d.tempMax ?? null,
        requirements: d.requirements,
        weightKg: d.weightKg,
        volumeM3: d.volumeM3 ?? null,
        lengthM: d.lengthM ?? null,
        widthM: d.widthM ?? null,
        heightM: d.heightM ?? null,
        bodyType: d.bodyType,
        distanceKm: d.distanceKm !== undefined ? Math.round(d.distanceKm) : null,
        pricePerKm: d.pricePerKm ?? null,
        // В базе Int, а с формы может прийти дробное (км × грн/км)
        priceOffered: Math.round(d.priceOffered),
        loadingDate: d.loadingDate,
        notes: d.notes,
        contactPhone: d.contactPhone,
      },
    });

    // «Зона ризику» — до розсилки, щоб перевізники одразу бачили позначку
    if (d.riskZone) await setCargoRisk(cargo.id, true).catch((e) => console.error("setCargoRisk:", e));

    // AI-диспетчер: координати, відстань маршруту і перша розсилка.
    // Помилка тут не повинна ламати створення вантажу — він уже збережений.
    try {
      const located = await ensureCargoCoords(cargo.id);
      if (located && located.distanceKm == null && located.fromLat != null && located.toLat != null) {
        const route = await distanceBetween(
          { lat: located.fromLat, lng: located.fromLng! },
          { lat: located.toLat, lng: located.toLng! }
        );
        await prisma.cargo.update({
          where: { id: cargo.id },
          data: { distanceKm: route.km, routeHours: route.hours, distanceIsRoad: route.isRoad },
        });
      }
      await normalizeCargoCities(cargo.id).catch((e) => console.error("normalizeCargoCities:", e));
      const result = await dispatchCargo(cargo.id);
      console.log(`AI-диспетчер: вантаж ${cargo.id}, радіус ${result.radiusKm}, сповіщено ${result.notified}`);
    } catch (matchError) {
      console.error("Ошибка AI-диспетчера (не критично):", matchError);
    }

    return NextResponse.json({ message: "Вантаж створено", cargo }, { status: 201 });
  } catch (error) {
    return serverError("ОШИБКА СОЗДАНИЯ ГРУЗА:", error);
  }
}
