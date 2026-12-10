import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";
import {
  getCurrentUser, unauthorized, forbidden, notFound, conflict, serverError,
} from "../../../../lib/api";
import { riskSet, setCargoRisk } from "../../../../lib/cargoRisk";
import { validationError } from "../../../../lib/api";
import { cargoCreateSchema } from "../../../../lib/validation";
import { dispatchCargo, ensureCargoCoords, normalizeCargoCities } from "../../../../lib/matching";
import { distanceBetween } from "../../../../lib/geo";
import { appUrl, esc, notifyUser } from "../../../../lib/telegram";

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

/**
 * Редагувати вантаж — поки перевізника не обрано.
 * Якщо змінились умови (маршрут, вага, кузов, дата, ціна), чинні пропозиції скасовуються:
 * перевізники отримують повідомлення і вантаж розсилається заново.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const { id } = await params;

    const cargo = await prisma.cargo.findUnique({ where: { id }, include: { order: { select: { id: true } } } });
    if (!cargo) return notFound();
    if (cargo.customerId !== user.id) return forbidden();
    if (cargo.order) return conflict("Перевізника вже обрано — змінити вантаж не можна");
    if (cargo.status !== "PUBLISHED") return conflict("Редагувати можна лише вантаж, що на біржі");

    const parsed = cargoCreateSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const d = parsed.data;

    const routeChanged =
      d.fromCity !== cargo.fromCity || d.toCity !== cargo.toCity || d.fromAddress !== cargo.fromAddress || d.toAddress !== cargo.toAddress;
    const termsChanged =
      routeChanged ||
      d.weightKg !== cargo.weightKg ||
      d.bodyType !== cargo.bodyType ||
      Math.round(d.priceOffered) !== cargo.priceOffered ||
      d.loadingDate.toISOString().slice(0, 10) !== cargo.loadingDate.toISOString().slice(0, 10);

    await prisma.cargo.update({
      where: { id },
      data: {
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
        pricePerKm: d.pricePerKm ?? null,
        priceOffered: Math.round(d.priceOffered),
        loadingDate: d.loadingDate,
        notes: d.notes,
        contactPhone: d.contactPhone,
        // Новий маршрут — координати і відстань рахуємо заново
        ...(routeChanged ? { fromLat: null, fromLng: null, toLat: null, toLng: null, distanceKm: null, routeHours: null, distanceIsRoad: false } : {}),
        ...(termsChanged ? { dispatchRadiusKm: null, dispatchedAt: null } : {}),
      },
    });
    if (typeof d.riskZone === "boolean") await setCargoRisk(id, d.riskZone).catch(() => {});

    if (termsChanged) {
      // Чинні пропозиції були на старі умови — скасовуємо і повідомляємо перевізників
      const pending = await prisma.offer.findMany({ where: { cargoId: id, status: "pending" }, select: { carrierId: true } });
      await prisma.offer.updateMany({ where: { cargoId: id, status: "pending" }, data: { status: "rejected" } });
      await prisma.cargoNotification.deleteMany({ where: { cargoId: id } });
      await Promise.allSettled(
        [...new Set(pending.map((p) => p.carrierId))].map((carrierId) =>
          notifyUser(
            carrierId,
            `✏️ <b>Замовник змінив умови вантажу</b>\n${esc(d.fromCity)} → ${esc(d.toCity)}\nВашу пропозицію скасовано — подивіться нові умови і запропонуйте знову, якщо підходить.`,
            [[{ text: "Переглянути вантаж", url: `${appUrl()}/uk/dashboard/search-cargo` }]]
          )
        )
      );

      try {
        const located = await ensureCargoCoords(id);
        if (located && located.distanceKm == null && located.fromLat != null && located.toLat != null) {
          const route = await distanceBetween({ lat: located.fromLat, lng: located.fromLng! }, { lat: located.toLat, lng: located.toLng! });
          await prisma.cargo.update({ where: { id }, data: { distanceKm: route.km, routeHours: route.hours, distanceIsRoad: route.isRoad } });
        }
        if (routeChanged) await normalizeCargoCities(id).catch(() => {});
        await dispatchCargo(id);
      } catch (e) {
        console.error("Редагування вантажу: диспетчер (не критично)", e);
      }
    }
    return NextResponse.json({ message: termsChanged ? "Вантаж оновлено і розіслано заново" : "Вантаж оновлено" });
  } catch (error) {
    return serverError("Редагування вантажу:", error);
  }
}
