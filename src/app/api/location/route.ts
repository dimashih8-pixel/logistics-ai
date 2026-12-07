import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";
import {
  getCurrentUser, unauthorized, forbidden, notFound, conflict, validationError, serverError,
} from "../../../lib/api";
import { locationSchema, gpsSettingsSchema } from "../../../lib/validation";
import { reverseGeocode, straightKm } from "../../../lib/geo";
import { findCargosForCarrierThrottled } from "../../../lib/matching";

/**
 * GPS водія.
 * GET   — налаштування: чи увімкнено, яка машина активна, остання точка.
 * PATCH — увімкнути/вимкнути, обрати машину, в якій водій зараз.
 * POST  — нова точка від браузера. Приймається лише якщо водій дав згоду (gpsEnabled).
 */

async function carrierOnly() {
  const user = await getCurrentUser();
  if (!user) return { error: unauthorized() };
  if (user.role !== "CARRIER") return { error: forbidden("Геолокація — лише для перевізників") };
  return { user };
}

export async function GET() {
  try {
    const { user, error } = await carrierOnly();
    if (error) return error;

    const me = await prisma.user.findUnique({
      where: { id: user!.id },
      select: { gpsEnabled: true, activeVehicleId: true, lastLat: true, lastLng: true, locationAt: true },
    });
    const vehicle = me?.activeVehicleId
      ? await prisma.vehicle.findFirst({
          where: { id: me.activeVehicleId, carrierId: user!.id },
          select: { id: true, plateNumber: true, currentCity: true },
        })
      : null;
    return NextResponse.json({ ...me, activeVehicle: vehicle });
  } catch (e) {
    return serverError("GPS GET:", e);
  }
}

export async function PATCH(req: Request) {
  try {
    const { user, error } = await carrierOnly();
    if (error) return error;

    const parsed = gpsSettingsSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { gpsEnabled, activeVehicleId } = parsed.data;

    if (activeVehicleId) {
      const v = await prisma.vehicle.findUnique({ where: { id: activeVehicleId }, select: { carrierId: true } });
      if (!v || v.carrierId !== user!.id) return notFound("Машину не знайдено");
    }

    const data: Record<string, unknown> = {};
    if (activeVehicleId !== undefined) data.activeVehicleId = activeVehicleId;
    if (gpsEnabled === true) {
      data.gpsEnabled = true;
      data.gpsConsentAt = new Date();
    }
    if (gpsEnabled === false) {
      // Вимкнення — стираємо останню точку, щоб не зберігати зайвих даних
      data.gpsEnabled = false;
      data.lastLat = null;
      data.lastLng = null;
      data.lastAccuracyM = null;
      data.locationAt = null;
    }

    await prisma.user.update({ where: { id: user!.id }, data });
    return NextResponse.json({ message: gpsEnabled === false ? "Геолокацію вимкнено" : "Збережено" });
  } catch (e) {
    return serverError("GPS PATCH:", e);
  }
}

export async function POST(req: Request) {
  try {
    const { user, error } = await carrierOnly();
    if (error) return error;

    const parsed = locationSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { lat, lng, accuracy } = parsed.data;

    const me = await prisma.user.findUnique({
      where: { id: user!.id },
      select: { gpsEnabled: true, activeVehicleId: true, lastLat: true, lastLng: true, locationAt: true },
    });
    // Без згоди координати не приймаємо
    if (!me?.gpsEnabled) return conflict("Геолокацію вимкнено");

    // Не частіше ніж раз на 30 секунд
    if (me.locationAt && Date.now() - me.locationAt.getTime() < 30_000) {
      return NextResponse.json({ message: "Зарано", skipped: true });
    }

    const now = new Date();
    await prisma.user.update({
      where: { id: user!.id },
      data: { lastLat: lat, lastLng: lng, lastAccuracyM: accuracy ?? null, locationAt: now },
    });

    // Активна машина водія отримує ті ж координати — по них працює AI-диспетчер
    let city: string | null = null;
    if (me.activeVehicleId) {
      const vehicle = await prisma.vehicle.findFirst({
        where: { id: me.activeVehicleId, carrierId: user!.id },
        select: { id: true, currentCity: true, currentLat: true, currentLng: true },
      });
      if (vehicle) {
        // Назву міста оновлюємо, лише якщо машина помітно зрушила (або міста ще немає)
        const moved =
          vehicle.currentLat == null ||
          straightKm({ lat: vehicle.currentLat, lng: vehicle.currentLng! }, { lat, lng }) > 3;
        city = vehicle.currentCity;
        if (moved || !city) city = (await reverseGeocode({ lat, lng })) ?? city;

        await prisma.vehicle.update({
          where: { id: vehicle.id },
          data: { currentLat: lat, currentLng: lng, currentCity: city, locationUpdatedAt: now },
        });
      }
    }

    // Машина могла під'їхати ближче до вантажів — шукаємо нові (не частіше разу на 2 хв)
    await findCargosForCarrierThrottled(user!.id).catch((e) => console.error("findCargosForCarrier:", e));

    return NextResponse.json({ message: "Місцезнаходження оновлено", city, at: now });
  } catch (e) {
    return serverError("GPS POST:", e);
  }
}
