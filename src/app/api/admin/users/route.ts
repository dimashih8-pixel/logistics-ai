import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "../../../../lib/db";
import { requireAdmin, notFound, badRequest, validationError, serverError } from "../../../../lib/api";
import { logAdmin } from "../../../../lib/adminLog";

// Користувачі з пошуком за ім'ям, email або телефоном
export async function GET(req: Request) {
  try {
    const { error } = await requireAdmin();
    if (error) return error;

    const sp = new URL(req.url).searchParams;
    const q = sp.get("q")?.trim();
    const role = sp.get("role");
    const users = await prisma.user.findMany({
      where: {
        ...(role ? { role: role as any } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { email: { contains: q, mode: "insensitive" } },
                { phone: { contains: q } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true, name: true, email: true, phone: true, role: true, rating: true, ratingCount: true,
        isVerified: true, verifiedNote: true, isBlocked: true, blockedReason: true, isOnline: true, createdAt: true,
        _count: { select: { vehicles: true, cargos: true, ordersAsCarrier: true, complaintsAgainst: true } },
      },
    });
    return NextResponse.json(users);
  } catch (e) {
    return serverError("admin users:", e);
  }
}

const actionSchema = z.object({
  userId: z.string().min(1),
  action: z.enum(["verify", "unverify", "block", "unblock"]),
  note: z.string().trim().max(500).optional(),
});

/**
 * verify — адміністратор вручну перевірив документи (обов'язково написати, що саме перевірено:
 *          не присвоюємо статус «Перевірено» без реальної перевірки);
 * block  — блокування після перевірки (обов'язкова причина). Заблокований не може увійти,
 *          його опубліковані вантажі знімаються, перевізник стає офлайн.
 */
export async function PATCH(req: Request) {
  try {
    const { user: admin, error } = await requireAdmin();
    if (error) return error;

    const parsed = actionSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { userId, action, note } = parsed.data;

    const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
    if (!target) return notFound("Користувача не знайдено");
    if (target.role === "ADMIN") return badRequest("Дії над адміністраторами недоступні");
    if ((action === "verify" || action === "block") && (!note || note.length < 3)) {
      return badRequest(action === "verify" ? "Опишіть, що саме перевірено" : "Вкажіть причину блокування");
    }

    if (action === "verify") {
      await prisma.user.update({ where: { id: userId }, data: { isVerified: true, verifiedAt: new Date(), verifiedNote: note } });
    } else if (action === "unverify") {
      await prisma.user.update({ where: { id: userId }, data: { isVerified: false, verifiedAt: null, verifiedNote: note ?? null } });
    } else if (action === "block") {
      await prisma.$transaction([
        prisma.user.update({
          where: { id: userId },
          data: { isBlocked: true, blockedReason: note, blockedAt: new Date(), isOnline: false, gpsEnabled: false },
        }),
        prisma.cargo.updateMany({ where: { customerId: userId, status: "PUBLISHED" }, data: { status: "CANCELLED" } }),
        prisma.offer.updateMany({ where: { carrierId: userId, status: "pending" }, data: { status: "rejected" } }),
      ]);
    } else {
      await prisma.user.update({ where: { id: userId }, data: { isBlocked: false, blockedReason: null, blockedAt: null } });
    }

    await logAdmin(admin!.id, `${action}_user`, "user", userId, note);
    return NextResponse.json({ message: "Збережено" });
  } catch (e) {
    return serverError("admin user action:", e);
  }
}
