import { NextResponse, after } from "next/server";
import { ZodError } from "zod";
import { auth } from "./auth";
import { prisma } from "./db";

export type SessionUser = {
  id: string;
  role: "CUSTOMER" | "CARRIER" | "ADMIN";
  name?: string | null;
  email?: string | null;
};

/**
 * Текущий пользователь из сессии. Только отсюда берём id — никогда из тела запроса.
 * Роль і блокування читаємо з бази: так блокування діє одразу, а призначення адміністратором
 * — без повторного входу.
 */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const session = await auth();
  const sessionUser = session?.user as any;
  if (!sessionUser?.id) return null;
  const user = await prisma.user.findUnique({
    where: { id: sessionUser.id },
    select: { id: true, role: true, name: true, email: true, isBlocked: true, passwordChangedAt: true },
  });
  if (!user || user.isBlocked) return null;
  // Пароль змінили після входу (напр. через відновлення) — стара сесія більше не діє
  if (user.passwordChangedAt && typeof sessionUser.iat === "number" && sessionUser.iat * 1000 < user.passwordChangedAt.getTime() - 1000) {
    return null;
  }
  return { id: user.id, role: user.role, name: user.name, email: user.email };
}

/** Лише для адміністратора: { user } або { error } з готовою відповіддю */
export async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user) return { user: null, error: unauthorized() };
  if (user.role !== "ADMIN") return { user: null, error: forbidden("Лише для адміністратора") };
  return { user, error: null };
}

export const unauthorized = () =>
  NextResponse.json({ error: "Потрібно увійти в акаунт" }, { status: 401 });

export const forbidden = (msg = "Немає доступу") =>
  NextResponse.json({ error: msg }, { status: 403 });

export const notFound = (msg = "Не знайдено") =>
  NextResponse.json({ error: msg }, { status: 404 });

export const badRequest = (msg: string) =>
  NextResponse.json({ error: msg }, { status: 400 });

export const conflict = (msg: string) =>
  NextResponse.json({ error: msg }, { status: 409 });

// Назви полів для повідомлень користувачу — сайт лише українською
const FIELD_LABELS: Record<string, string> = {
  email: "Email", password: "Пароль", name: "Ім'я", phone: "Телефон", role: "Роль",
  fromCity: "Звідки", toCity: "Куди", fromAddress: "Адреса завантаження", toAddress: "Адреса розвантаження",
  title: "Опис вантажу", category: "Тип вантажу", weightKg: "Вага", volumeM3: "Об'єм",
  lengthM: "Довжина", widthM: "Ширина", heightM: "Висота", pallets: "Палети",
  tempMin: "Температура від", tempMax: "Температура до", requirements: "Особливі вимоги",
  bodyType: "Тип транспорту", type: "Тип кузова", mode: "Режим оформлення", distanceKm: "Відстань",
  pricePerKm: "Ціна за км", priceOffered: "Ціна", loadingDate: "Дата завантаження",
  notes: "Коментар", contactPhone: "Контактний телефон", capacityKg: "Вантажопідйомність",
  plateNumber: "Номер", currentCity: "Місто", price: "Ціна", vehicleId: "Машина",
  cargoId: "Вантаж", offerId: "Пропозиція", status: "Статус", text: "Текст", rating: "Оцінка", waitRatePerHour: "Ставка простою", privacyAccepted: "Згода", token: "Посилання", reason: "Причина", cancel: "Скасування", accept: "Відповідь",
};

export function validationError(err: ZodError) {
  const first = err.issues[0];
  const key = first?.path.join(".");
  if (!key) return badRequest("Невірні дані");
  // Стандартні англійські тексти zod не показуємо
  const msg = /[а-яіїєґ]/i.test(first.message) ? first.message : "невірне значення";
  return badRequest(`${FIELD_LABELS[key] ?? key}: ${msg}`);
}

export function serverError(context: string, error: unknown) {
  console.error(context, error);
  // Власнику — в Telegram; after() відправляє вже після відповіді користувачу, не затримуючи її
  try {
    after(() => import("./alerts").then((m) => m.alertOwner(context, error)).catch(() => {}));
  } catch {
    import("./alerts").then((m) => m.alertOwner(context, error)).catch(() => {});
  }
  return NextResponse.json({ error: "Помилка сервера" }, { status: 500 });
}

/**
 * Якщо в налаштуваннях REQUIRE_EMAIL_VERIFICATION=true — публікувати вантажі і пропозиції
 * можна лише з підтвердженим email. Повертає готову відповідь-відмову або null.
 */
export async function requireVerifiedEmail(userId: string) {
  if (process.env.REQUIRE_EMAIL_VERIFICATION !== "true") return null;
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { emailVerified: true } });
  if (u?.emailVerified) return null;
  return forbidden("Спершу підтвердіть email — посилання ми надіслали вам у листі");
}
