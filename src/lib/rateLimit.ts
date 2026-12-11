import { NextResponse } from "next/server";
import { prisma } from "./db";

/**
 * Захист від ботів і спаму: не більше `max` дій за `windowSec` секунд на один ключ
 * (IP або акаунт). Лічильник у базі, тож працює однаково на всіх серверах Vercel.
 * Якщо база тимчасово недоступна — пропускаємо (краще пустити людину, ніж заблокувати всіх).
 */
let ready: Promise<void> | null = null;
function ensureTable() {
  if (!ready) {
    ready = prisma
      .$executeRawUnsafe(
        `CREATE TABLE IF NOT EXISTS "RateLimit" ("key" TEXT NOT NULL, "count" INTEGER NOT NULL, "resetAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("key"))`
      )
      .then(() => {})
      .catch((e) => {
        ready = null;
        throw e;
      });
  }
  return ready;
}

/** true — ліміт перевищено */
export async function isLimited(key: string, max: number, windowSec: number): Promise<boolean> {
  try {
    await ensureTable();
    const rows = await prisma.$queryRawUnsafe<{ count: number }[]>(
      `INSERT INTO "RateLimit" ("key", "count", "resetAt") VALUES ($1, 1, NOW() + make_interval(secs => $2))
       ON CONFLICT ("key") DO UPDATE SET
         "count" = CASE WHEN "RateLimit"."resetAt" < NOW() THEN 1 ELSE "RateLimit"."count" + 1 END,
         "resetAt" = CASE WHEN "RateLimit"."resetAt" < NOW() THEN NOW() + make_interval(secs => $2) ELSE "RateLimit"."resetAt" END
       RETURNING "count"`,
      key.slice(0, 200),
      windowSec
    );
    // Зрідка прибираємо старі записи
    if (Math.random() < 0.01) {
      prisma.$executeRawUnsafe(`DELETE FROM "RateLimit" WHERE "resetAt" < NOW() - INTERVAL '1 day'`).catch(() => {});
    }
    return Number(rows[0]?.count ?? 0) > max;
  } catch (e) {
    console.error("rate limit:", e);
    return false;
  }
}

/** IP відвідувача (на Vercel — перший у x-forwarded-for) */
export function clientIp(req: Request) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

export const tooManyRequests = (msg = "Забагато спроб. Зачекайте трохи і спробуйте знову.") =>
  NextResponse.json({ error: msg }, { status: 429 });

/** Готова відмова або null */
export async function limit(key: string, max: number, windowSec: number, msg?: string) {
  return (await isLimited(key, max, windowSec)) ? tooManyRequests(msg) : null;
}
