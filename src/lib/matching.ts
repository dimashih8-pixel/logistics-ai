import type { Cargo } from "@prisma/client";
import { prisma } from "./db";

const NOTIFICATION_TTL_MS = 2 * 60 * 60 * 1000; // 2 часа

/**
 * AI-диспетчер: находит свободные активные машины онлайн-перевозчиков,
 * которые подходят по типу кузова и грузоподъёмности, и шлёт им уведомления.
 * Единственное место с этой логикой — раньше она была продублирована в /api/match.
 * Одному перевозчику — одно уведомление на груз, даже если у него несколько машин.
 */
export async function notifyMatchingCarriers(cargo: Cargo) {
  const vehicles = await prisma.vehicle.findMany({
    where: {
      isAvailable: true,
      status: "ACTIVE",
      carrier: { isOnline: true, role: "CARRIER" },
      type: cargo.bodyType,
      capacityKg: { gte: cargo.weightKg },
      // Не предлагаем груз его же владельцу
      carrierId: { not: cargo.customerId },
    },
    select: { carrierId: true, capacityKg: true },
  });

  // Лучшая (минимальный лишний запас грузоподъёмности) машина на каждого перевозчика
  const bestByCarrier = new Map<string, number>();
  for (const v of vehicles) {
    const spare = v.capacityKg - cargo.weightKg;
    const prev = bestByCarrier.get(v.carrierId);
    if (prev === undefined || spare < prev) bestByCarrier.set(v.carrierId, spare);
  }

  // Не дублируем уведомления, если они уже были
  const existing = await prisma.cargoNotification.findMany({
    where: { cargoId: cargo.id },
    select: { carrierId: true },
  });
  const alreadyNotified = new Set(existing.map((n) => n.carrierId));

  const data = [...bestByCarrier.entries()]
    .filter(([carrierId]) => !alreadyNotified.has(carrierId))
    .map(([carrierId, spare]) => ({
      cargoId: cargo.id,
      carrierId,
      // Чем меньше лишнего запаса, тем точнее совпадение (score от 0 до 1)
      score: cargo.weightKg / (cargo.weightKg + spare),
      status: "pending",
      expiresAt: new Date(Date.now() + NOTIFICATION_TTL_MS),
    }));

  if (data.length > 0) {
    await prisma.cargoNotification.createMany({ data });
  }
  return data.length;
}
