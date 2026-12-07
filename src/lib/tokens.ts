import { randomBytes, createHash } from "crypto";
import { prisma } from "./db";

export type TokenType = "VERIFY_EMAIL" | "RESET_PASSWORD" | "TELEGRAM_LINK";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/**
 * Одноразовий токен для посилання в листі.
 * Повертає сам токен (лише для листа); у базу пишемо тільки його SHA-256 хеш —
 * навіть якщо базу викрадуть, посиланнями з неї скористатися не вийде.
 */
export async function createToken(userId: string, type: TokenType, ttlMs: number) {
  const token = randomBytes(32).toString("base64url");
  await prisma.authToken.create({
    data: { userId, type, tokenHash: sha256(token), expiresAt: new Date(Date.now() + ttlMs) },
  });
  return token;
}

/** Перевірити і "спалити" токен. Повертає userId або причину відмови. */
export async function consumeToken(token: string, type: TokenType): Promise<{ userId: string } | { error: string }> {
  if (!token || token.length < 20) return { error: "Невірне посилання" };
  const row = await prisma.authToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!row || row.type !== type) return { error: "Посилання недійсне" };
  if (row.usedAt) return { error: "Посилання вже використано" };
  if (row.expiresAt < new Date()) return { error: "Термін дії посилання минув. Запросіть новий лист." };

  // Позначаємо використаним атомарно — повторний клік не спрацює
  const res = await prisma.authToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (res.count === 0) return { error: "Посилання вже використано" };
  return { userId: row.userId };
}

/** Чи надсилали такий лист менше ніж waitMs тому (захист від спаму листами) */
export async function sentRecently(userId: string, type: TokenType, waitMs: number) {
  const last = await prisma.authToken.findFirst({
    where: { userId, type },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  return Boolean(last && Date.now() - last.createdAt.getTime() < waitMs);
}
