// Створення вантажу — спільне для сайту і Telegram-бота
import { prisma } from "./db";
import type { z } from "zod";
import type { cargoCreateSchema } from "./validation";
import { dispatchCargo, ensureCargoCoords, normalizeCargoCities } from "./matching";
import { distanceBetween } from "./geo";
import { setCargoRisk } from "./cargoRisk";

export type CargoInput = z.infer<typeof cargoCreateSchema>;

/** Зберігає вантаж, рахує маршрут і запускає ШІ-диспетчер. Повертає створений вантаж. */
export async function createCargo(userId: string, d: CargoInput) {
    const user = { id: userId };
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

    return cargo;
}
