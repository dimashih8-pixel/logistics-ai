import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "../../../../lib/db";
import { requireAdmin, notFound, conflict, validationError, serverError } from "../../../../lib/api";
import { logAdmin } from "../../../../lib/adminLog";

export async function GET(req: Request) {
  try {
    const { error } = await requireAdmin();
    if (error) return error;

    const status = new URL(req.url).searchParams.get("status");
    const cargos = await prisma.cargo.findMany({
      where: status ? { status: status as any } : {},
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        customer: { select: { id: true, name: true, isBlocked: true } },
        _count: { select: { offers: true, notifications: true } },
      },
    });
    return NextResponse.json(cargos);
  } catch (e) {
    return serverError("admin cargos:", e);
  }
}

const schema = z.object({
  cargoId: z.string().min(1),
  note: z.string().trim().min(3, "вкажіть причину").max(500),
});

// Зняти вантаж з біржі (напр. підозрілий або дубль). Лише поки по ньому немає замовлення.
export async function PATCH(req: Request) {
  try {
    const { user, error } = await requireAdmin();
    if (error) return error;

    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);

    const cargo = await prisma.cargo.findUnique({ where: { id: parsed.data.cargoId }, select: { status: true } });
    if (!cargo) return notFound("Вантаж не знайдено");
    if (cargo.status !== "PUBLISHED") return conflict("Знімати можна лише опубліковані вантажі без замовлення");

    await prisma.$transaction([
      prisma.cargo.update({ where: { id: parsed.data.cargoId }, data: { status: "CANCELLED" } }),
      prisma.offer.updateMany({ where: { cargoId: parsed.data.cargoId, status: "pending" }, data: { status: "rejected" } }),
      prisma.cargoNotification.updateMany({ where: { cargoId: parsed.data.cargoId, status: "pending" }, data: { status: "expired" } }),
    ]);
    await logAdmin(user!.id, "cancel_cargo", "cargo", parsed.data.cargoId, parsed.data.note);
    return NextResponse.json({ message: "Вантаж знято з біржі" });
  } catch (e) {
    return serverError("admin cancel cargo:", e);
  }
}
