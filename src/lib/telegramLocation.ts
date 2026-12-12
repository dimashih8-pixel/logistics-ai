// Геопозиція водія з Telegram: «Транслювати геопозицію» в чаті з ботом.
// Телеграм надсилає точки навіть із заблокованим екраном — замовник бачить машину на сторінці замовлення,
// а бот стежить, скільки водій за кермом без зупинки, і нагадує про відпочинок.
// Лише за бажанням водія: він сам вмикає трансляцію і може зупинити її будь-коли.
import { prisma } from "./db";
import { reverseGeocode, straightKm, type Point } from "./geo";
import { sendMessage } from "./telegram";
import { findCargosForCarrierThrottled } from "./matching";

const ACTIVE = ["CONFIRMED", "ARRIVED_LOADING", "LOADED", "IN_TRANSIT", "ARRIVED_UNLOADING"];

const MIN_STEP_MS = 60_000;          // швидкість рахуємо по точках не частіше разу на хвилину
const MOVING_KMH = 8;                // повільніше — вважаємо, що стоїть (похибка GPS)
const GAP_RESET_MS = 30 * 60_000;    // точок не було пів години — значить, відпочивав або вимкнув трансляцію
const REST_RESET_MS = 20 * 60_000;   // постояв 20 хв — лічильник «за кермом» з нуля
const DRIVE_LIMIT_MS = 4 * 3600_000; // перше нагадування після 4 годин без зупинки
const REMIND_EVERY_MS = 45 * 60_000; // далі — кожні 45 хв, поки не зупиниться

let schemaReady: Promise<void> | null = null;
function ensureDriveSchema() {
  if (!schemaReady) {
    schemaReady = prisma
      .$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "DriveState" (
        "userId" TEXT NOT NULL,
        "prevLat" DOUBLE PRECISION, "prevLng" DOUBLE PRECISION, "prevAt" TIMESTAMP(3),
        "driveStart" TIMESTAMP(3), "stoppedSince" TIMESTAMP(3), "lastRemindAt" TIMESTAMP(3),
        CONSTRAINT "DriveState_pkey" PRIMARY KEY ("userId"))`)
      .then(() => undefined)
      .catch((e) => {
        schemaReady = null;
        throw e;
      });
  }
  return schemaReady;
}

type DriveState = {
  prevLat: number | null; prevLng: number | null; prevAt: Date | null;
  driveStart: Date | null; stoppedSince: Date | null; lastRemindAt: Date | null;
};

/** Повідомлення з геопозицією від користувача (нове або оновлення трансляції) */
export async function handleLocationMessage(chatId: string, msg: any, isUpdate: boolean) {
  const loc = msg.location;
  if (!loc || typeof loc.latitude !== "number") return;
  const link = await prisma.telegramLink.findUnique({ where: { chatId } });
  if (!link) {
    if (!isUpdate) await sendMessage(chatId, "Цей чат не підключено до акаунта. Натисніть «Підключити Telegram» у кабінеті на сайті.");
    return;
  }
  const u = await prisma.user.findUnique({
    where: { id: link.userId },
    select: { id: true, role: true, isBlocked: true, gpsConsentAt: true, activeVehicleId: true },
  });
  if (!u || u.isBlocked) return;
  if (u.role !== "CARRIER") {
    if (!isUpdate) await sendMessage(chatId, "Геопозицію передають лише перевізники.");
    return;
  }

  const p: Point = { lat: loc.latitude, lng: loc.longitude };
  const now = new Date();
  const live = isUpdate || Boolean(loc.live_period);

  // Водій сам надіслав геопозицію — це і є згода
  await prisma.user.update({
    where: { id: u.id },
    data: {
      gpsEnabled: true,
      ...(u.gpsConsentAt ? {} : { gpsConsentAt: now }),
      lastLat: p.lat,
      lastLng: p.lng,
      lastAccuracyM: typeof loc.horizontal_accuracy === "number" ? loc.horizontal_accuracy : null,
      locationAt: now,
      isOnline: true,
    },
  });
  await moveVehicle(u.id, u.activeVehicleId, p, now);

  if (!isUpdate) {
    await sendMessage(
      chatId,
      live
        ? "📍 <b>Трансляцію увімкнено.</b>\nЗамовник бачить машину на сторінці замовлення. Якщо будете за кермом понад 4 години без зупинки — нагадаю відпочити ☕\nЗупинити можна будь-коли кнопкою «Зупинити трансляцію» в чаті."
        : "📍 Отримав вашу точку.\nЩоб замовник бачив машину весь рейс, а я нагадував про відпочинок, увімкніть трансляцію: 📎 → <b>Геопозиція</b> → <b>Транслювати геопозицію</b> (наприклад, на 8 годин)."
    );
  }

  if (live) await trackDriving(u.id, chatId, p, now).catch((e) => console.error("Відпочинок водія:", e));
  await findCargosForCarrierThrottled(u.id).catch(() => {});
}

/** Машина в рейсі (або активна машина водія) отримує ці ж координати */
async function moveVehicle(userId: string, activeVehicleId: string | null, p: Point, now: Date) {
  const order = await prisma.order.findFirst({
    where: { carrierId: userId, status: { in: ACTIVE as any }, vehicleId: { not: null } },
    orderBy: { updatedAt: "desc" },
    select: { vehicleId: true },
  });
  const vehicleId = order?.vehicleId || activeVehicleId;
  if (!vehicleId) return;
  const v = await prisma.vehicle.findFirst({
    where: { id: vehicleId, carrierId: userId },
    select: { id: true, currentCity: true, currentLat: true, currentLng: true },
  });
  if (!v) return;
  const moved = v.currentLat == null || straightKm({ lat: v.currentLat, lng: v.currentLng! }, p) > 3;
  const city = moved || !v.currentCity ? (await reverseGeocode(p).catch(() => null)) ?? v.currentCity : v.currentCity;
  await prisma.vehicle.update({
    where: { id: v.id },
    data: { currentLat: p.lat, currentLng: p.lng, currentCity: city, locationUpdatedAt: now },
  });
}

/** Скільки водій їде без зупинки; після 4 годин — нагадування про перерву */
async function trackDriving(userId: string, chatId: string, p: Point, now: Date) {
  await ensureDriveSchema();
  const rows = await prisma.$queryRawUnsafe<DriveState[]>(
    `SELECT "prevLat","prevLng","prevAt","driveStart","stoppedSince","lastRemindAt" FROM "DriveState" WHERE "userId" = $1`,
    userId
  );
  const st: DriveState = rows[0] ?? { prevLat: null, prevLng: null, prevAt: null, driveStart: null, stoppedSince: null, lastRemindAt: null };

  if (st.prevAt && now.getTime() - st.prevAt.getTime() < MIN_STEP_MS) return; // зарано, чекаємо наступну точку

  if (!st.prevAt || st.prevLat == null || now.getTime() - st.prevAt.getTime() > GAP_RESET_MS) {
    // Перша точка або довга перерва — починаємо рахувати заново
    st.driveStart = null;
    st.stoppedSince = null;
    st.lastRemindAt = null;
  } else {
    const hours = (now.getTime() - st.prevAt.getTime()) / 3600_000;
    const kmh = straightKm({ lat: st.prevLat, lng: st.prevLng! }, p) / hours;
    if (kmh >= MOVING_KMH) {
      st.stoppedSince = null;
      st.driveStart ??= st.prevAt;
    } else {
      st.stoppedSince ??= st.prevAt;
      if (now.getTime() - st.stoppedSince.getTime() >= REST_RESET_MS) {
        st.driveStart = null;
        st.lastRemindAt = null;
      }
    }

    const driving = st.driveStart && !st.stoppedSince ? now.getTime() - st.driveStart.getTime() : 0;
    if (driving >= DRIVE_LIMIT_MS && (!st.lastRemindAt || now.getTime() - st.lastRemindAt.getTime() >= REMIND_EVERY_MS)) {
      st.lastRemindAt = now;
      await sendRestReminder(chatId, driving, p);
    }
  }

  await prisma.$executeRawUnsafe(
    `INSERT INTO "DriveState" ("userId","prevLat","prevLng","prevAt","driveStart","stoppedSince","lastRemindAt")
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT ("userId") DO UPDATE SET "prevLat"=$2,"prevLng"=$3,"prevAt"=$4,"driveStart"=$5,"stoppedSince"=$6,"lastRemindAt"=$7`,
    userId, p.lat, p.lng, now, st.driveStart, st.stoppedSince, st.lastRemindAt
  );
}

async function sendRestReminder(chatId: string, drivingMs: number, p: Point) {
  const h = Math.floor(drivingMs / 3600_000);
  const m = Math.floor((drivingMs % 3600_000) / 60_000);
  const near = (q: string) => `https://www.google.com/maps/search/${encodeURIComponent(q)}/@${p.lat},${p.lng},13z`;
  await sendMessage(
    chatId,
    `☕ <b>Ви за кермом уже ${h} год${m ? ` ${m} хв` : ""} без зупинки.</b>\nЧас на перерву: зупиніться хоча б на 15–20 хвилин — кава, розім'ятися, свіже повітря. Кілька хвилин нічого не вирішують, а безпека — все.`,
    [[{ text: "⛽ Найближчі АЗС", url: near("АЗС") }, { text: "🅿️ Стоянки для фур", url: near("стоянка для вантажівок") }]]
  );
}
