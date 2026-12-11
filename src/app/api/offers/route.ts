import { NextResponse } from "next/server";
import { limit, clientIp } from "../../../lib/rateLimit";
import { prisma } from "../../../lib/db";
import {
  getCurrentUser, unauthorized, forbidden, notFound, badRequest, conflict,
  validationError, serverError, requireVerifiedEmail,
} from "../../../lib/api";
import { offerCreateSchema } from "../../../lib/validation";
import { isConfirmedStage } from "../../../lib/orderStatus";
import { createOffer } from "../../../lib/offers";
import { recommendOffers } from "../../../lib/recommend";
import { reliabilityFor } from "../../../lib/reputation";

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
      const [carriers, stats] = await Promise.all([
        prisma.user.findMany({
          where: { id: { in: carrierIds } },
          select: { id: true, name: true, rating: true, ratingCount: true, isVerified: true, createdAt: true },
        }),
        reliabilityFor(carrierIds),
      ]);
      const byId = new Map(carriers.map((c) => [c.id, c]));

      const withCarrier = offers.map((o) => ({
        ...o,
        carrier: byId.get(o.carrierId)
          ? { ...byId.get(o.carrierId)!, ...stats.get(o.carrierId)! }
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
    const limited = await limit(`offer:${user.id}`, 40, 3600, "Забагато пропозицій за годину. Зачекайте трохи.");
    if (limited) return limited;
    const notVerified = await requireVerifiedEmail(user.id);
    if (notVerified) return notVerified;

    const parsed = offerCreateSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { cargoId, vehicleId, price } = parsed.data;

    const result = await createOffer(user.id, { cargoId, vehicleId, price });
    if (!result.ok) {
      if (result.status === 404) return notFound(result.error);
      if (result.status === 409) return conflict(result.error);
      return forbidden(result.error);
    }

    return NextResponse.json(
      { message: result.updated ? "Пропозицію оновлено" : "Пропозицію створено", offer: result.offer },
      { status: result.updated ? 200 : 201 }
    );
  } catch (error) {
    return serverError("Помилка створення пропозиції:", error);
  }
}
