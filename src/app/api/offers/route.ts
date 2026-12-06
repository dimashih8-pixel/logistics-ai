import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";
import {
  getCurrentUser, unauthorized, forbidden, notFound, badRequest, conflict,
  validationError, serverError,
} from "../../../lib/api";
import { offerCreateSchema } from "../../../lib/validation";
import { isConfirmedStage } from "../../../lib/orderStatus";
import { distancesTo } from "../../../lib/geo";
import { ensureCargoCoords } from "../../../lib/matching";
import { recommendOffers } from "../../../lib/recommend";

export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();

    const { searchParams } = new URL(req.url);
    const cargoId = searchParams.get("cargoId");
    const carrierId = searchParams.get("carrierId");

    if (cargoId) {
      // Предложения по грузу видит только владелец груза
      const cargo = await prisma.cargo.findUnique({ where: { id: cargoId }, select: { customerId: true } });
      if (!cargo) return notFound();
      if (cargo.customerId !== user.id) return forbidden();

      const offers = await prisma.offer.findMany({
        where: { cargoId },
        include: { vehicle: true },
        orderBy: { price: "asc" },
      });

      // Дані для порівняння перевізників — лише реальні показники з бази
      const carrierIds = [...new Set(offers.map((o) => o.carrierId))];
      const [carriers, completed, cancelled] = await Promise.all([
        prisma.user.findMany({
          where: { id: { in: carrierIds } },
          select: { id: true, name: true, rating: true, isVerified: true, createdAt: true },
        }),
        prisma.order.groupBy({
          by: ["carrierId"],
          where: { carrierId: { in: carrierIds }, status: "COMPLETED" },
          _count: { _all: true },
        }),
        prisma.order.groupBy({
          by: ["carrierId"],
          where: { carrierId: { in: carrierIds }, status: "CANCELLED" },
          _count: { _all: true },
        }),
      ]);
      const byId = new Map(carriers.map((c) => [c.id, c]));
      const completedBy = new Map(completed.map((c) => [c.carrierId, c._count._all]));
      const cancelledBy = new Map(cancelled.map((c) => [c.carrierId, c._count._all]));

      const withCarrier = offers.map((o) => ({
        ...o,
        carrier: byId.get(o.carrierId)
          ? {
              ...byId.get(o.carrierId)!,
              completedOrders: completedBy.get(o.carrierId) ?? 0,
              cancelledOrders: cancelledBy.get(o.carrierId) ?? 0,
            }
          : null,
      }));

      // Рекомендація диспетчера з поясненням — лише серед актуальних пропозицій
      const rec = recommendOffers(withCarrier);
      return NextResponse.json(
        withCarrier.map((o) => ({ ...o, rec: rec.get(o.id) ?? null }))
      );
    }

    if (carrierId) {
      // Перевозчик видит только свои предложения
      if (carrierId !== user.id) return forbidden();

      const offers = await prisma.offer.findMany({
        where: { carrierId: user.id },
        include: {
          cargo: {
            include: {
              customer: { select: { name: true, phone: true } },
              order: { select: { id: true, status: true, carrierId: true } },
            },
          },
          vehicle: true,
        },
        orderBy: { createdAt: "desc" },
      });

      // Телефон замовника — лише коли замовлення з цим перевізником підтверджене
      return NextResponse.json(
        offers.map((o) => {
          const order = o.cargo.order;
          const open = order && order.carrierId === user.id && isConfirmedStage(order.status);
          const { contactPhone, customer, ...cargo } = o.cargo;
          return {
            ...o,
            cargo: {
              ...cargo,
              contactPhone: open ? contactPhone : null,
              customer: customer ? { name: customer.name, phone: open ? customer.phone : null } : null,
              order: order && order.carrierId === user.id ? { id: order.id, status: order.status } : null,
            },
          };
        })
      );
    }

    return badRequest("Не вказано параметри");
  } catch (error) {
    return serverError("Помилка отримання пропозицій:", error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    if (user.role !== "CARRIER") return forbidden("Пропозиції можуть надсилати лише перевізники");

    const parsed = offerCreateSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { cargoId, vehicleId, price } = parsed.data;

    const [cargo, vehicle] = await Promise.all([
      prisma.cargo.findUnique({ where: { id: cargoId }, select: { status: true, customerId: true } }),
      prisma.vehicle.findUnique({ where: { id: vehicleId } }),
    ]);

    if (!cargo) return notFound("Вантаж не знайдено");
    if (cargo.status !== "PUBLISHED") return conflict("Вантаж вже не приймає пропозиції");
    if (cargo.customerId === user.id) return forbidden("Не можна робити пропозицію на свій вантаж");
    if (!vehicle || vehicle.carrierId !== user.id) return forbidden("Це не ваша машина");
    if (!vehicle.isAvailable || vehicle.status !== "ACTIVE") return conflict("Машина зайнята або на ремонті");

    // Повторная ставка того же перевозчика по тому же грузу — обновляем цену, а не плодим дубли
    const existing = await prisma.offer.findFirst({
      where: { cargoId, carrierId: user.id, status: "pending" },
    });

    // Відстань машини до місця завантаження і час прибуття — для порівняння пропозицій
    let distance: { km: number; hours: number | null; isRoad: boolean } | null = null;
    try {
      const c = await ensureCargoCoords(cargoId);
      if (c?.fromLat != null && vehicle.currentLat != null && vehicle.currentLng != null) {
        [distance] = await distancesTo(
          [{ lat: vehicle.currentLat, lng: vehicle.currentLng }],
          { lat: c.fromLat, lng: c.fromLng! }
        );
      }
    } catch (e) {
      console.error("Відстань для пропозиції не пораховано:", e);
    }
    const distData = {
      distanceKm: distance?.km ?? null,
      etaHours: distance?.hours ?? null,
      distanceIsRoad: distance?.isRoad ?? false,
    };

    const offer = existing
      ? await prisma.offer.update({ where: { id: existing.id }, data: { price, vehicleId, ...distData } })
      : await prisma.offer.create({ data: { cargoId, carrierId: user.id, vehicleId, price, ...distData } });

    return NextResponse.json(
      { message: existing ? "Пропозицію оновлено" : "Пропозицію створено", offer },
      { status: existing ? 200 : 201 }
    );
  } catch (error) {
    return serverError("Помилка створення пропозиції:", error);
  }
}
