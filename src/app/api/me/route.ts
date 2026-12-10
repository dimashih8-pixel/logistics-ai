import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../../../lib/db";
import { getCurrentUser, unauthorized, badRequest, conflict, validationError, serverError } from "../../../lib/api";
import { passwordSchema } from "../../../lib/validation";
import { ensureTelegramSchema } from "../../../lib/telegram";

// Мій профіль
export async function GET() {
  try {
    const me = await getCurrentUser();
    if (!me) return unauthorized();
    const u = await prisma.user.findUnique({
      where: { id: me.id },
      select: { name: true, email: true, phone: true, role: true, createdAt: true, isVerified: true, rating: true, ratingCount: true },
    });
    return NextResponse.json(u);
  } catch (e) {
    return serverError("me GET:", e);
  }
}

const profileSchema = z.object({
  name: z.string().trim().min(1, "вкажіть ім'я").max(100),
  phone: z
    .string()
    .trim()
    .max(30)
    .refine((p) => p === "" || /^[+\d][\d\s()-]{6,}$/.test(p), "невірний номер телефону"),
});

const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, "вкажіть поточний пароль"),
  newPassword: passwordSchema,
});

// Змінити ім'я і телефон (action=profile) або пароль (action=password)
export async function PATCH(req: Request) {
  try {
    const me = await getCurrentUser();
    if (!me) return unauthorized();
    const body = await req.json().catch(() => ({}));

    if (body.action === "password") {
      const parsed = passwordChangeSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error);
      const u = await prisma.user.findUnique({ where: { id: me.id }, select: { passwordHash: true } });
      if (!u?.passwordHash || !(await bcrypt.compare(parsed.data.currentPassword, u.passwordHash))) {
        return badRequest("Поточний пароль невірний");
      }
      if (parsed.data.currentPassword === parsed.data.newPassword) return badRequest("Новий пароль збігається зі старим");
      await prisma.user.update({
        where: { id: me.id },
        // Після зміни пароля всі інші сесії (інші телефони/браузери) стають недійсними
        data: { passwordHash: await bcrypt.hash(parsed.data.newPassword, 12), passwordChangedAt: new Date() },
      });
      return NextResponse.json({ message: "Пароль змінено. Увійдіть знову з новим паролем." });
    }

    const parsed = profileSchema.safeParse(body);
    if (!parsed.success) return validationError(parsed.error);
    await prisma.user.update({
      where: { id: me.id },
      data: { name: parsed.data.name, phone: parsed.data.phone || null },
    });
    return NextResponse.json({ message: "Збережено" });
  } catch (e) {
    return serverError("me PATCH:", e);
  }
}

const ACTIVE = ["CARRIER_SELECTED", "CONFIRMED", "ARRIVED_LOADING", "LOADED", "IN_TRANSIT", "ARRIVED_UNLOADING"];

/**
 * Видалити акаунт. Особисті дані (ім'я, email, телефон, координати, Telegram) стираються;
 * завершені замовлення і відгуки лишаються знеособленими — вони потрібні іншій стороні угоди.
 */
export async function DELETE(req: Request) {
  try {
    const me = await getCurrentUser();
    if (!me) return unauthorized();
    if (me.role === "ADMIN") return badRequest("Акаунт адміністратора так не видаляється");
    const body = await req.json().catch(() => ({}));

    const u = await prisma.user.findUnique({ where: { id: me.id }, select: { passwordHash: true } });
    if (!u?.passwordHash || !(await bcrypt.compare(String(body.password || ""), u.passwordHash))) {
      return badRequest("Невірний пароль");
    }

    const active = await prisma.order.count({
      where: { OR: [{ customerId: me.id }, { carrierId: me.id }], status: { in: ACTIVE as any } },
    });
    if (active) return conflict("Спершу завершіть активні замовлення — інша сторона на вас розраховує");

    await ensureTelegramSchema();
    const rnd = Math.random().toString(36).slice(2);
    await prisma.$transaction([
      // Вантажі без замовлень — прибираємо з біржі
      prisma.cargo.updateMany({ where: { customerId: me.id, status: "PUBLISHED", order: null }, data: { status: "CANCELLED" } }),
      prisma.offer.updateMany({ where: { carrierId: me.id, status: "pending" }, data: { status: "declined" } }),
      prisma.vehicle.updateMany({
        where: { carrierId: me.id },
        data: { isAvailable: false, plateNumber: null, currentLat: null, currentLng: null, currentCity: null },
      }),
      prisma.telegramLink.deleteMany({ where: { userId: me.id } }),
      prisma.verificationRequest.deleteMany({ where: { userId: me.id } }),
      prisma.user.update({
        where: { id: me.id },
        data: {
          name: "Видалений користувач",
          email: `deleted-${me.id}-${rnd}@deleted.invalid`,
          phone: null,
          passwordHash: null,
          emailVerified: null,
          isOnline: false,
          gpsEnabled: false,
          lastLat: null,
          lastLng: null,
          lastAccuracyM: null,
          locationAt: null,
          activeVehicleId: null,
          isBlocked: true,
          blockedReason: "Акаунт видалено користувачем",
          blockedAt: new Date(),
          passwordChangedAt: new Date(),
        },
      }),
    ]);
    return NextResponse.json({ message: "Акаунт видалено" });
  } catch (e) {
    return serverError("me DELETE:", e);
  }
}
