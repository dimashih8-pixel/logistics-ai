// Зрив перевезення / форс-мажор — серверна логіка (правила — у lib/incidents.ts).
import { prisma } from "./db";
import {
  INCIDENT_RULES, AUTO_ACCEPT_HOURS, STRIKES_LIMIT,
  effectivePercent, penaltyFromPercent, type Side,
} from "./incidents";
import { calcWait, finishedWaitCharge } from "./downtime";
import { freeVehicle, type FlowResult } from "./orderFlow";
import { appUrl, esc, notifyUser } from "./telegram";
import { alertOwner } from "./alerts";
import { checkAlerts } from "./airAlerts";
import { oblastOf } from "./geo";

const fail = (status: 403 | 404 | 409, error: string): FlowResult => ({ ok: false, status, error });

/**
 * Таблиця OrderIncident створюється автоматично (лише додавання, наявні дані не чіпаються).
 * Окрема таблиця — таблиці Order і Cargo не змінюємо.
 */
let schemaReady: Promise<void> | null = null;
export function ensureIncidentSchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "OrderIncident" (
        "id" TEXT NOT NULL,
        "orderId" TEXT NOT NULL,
        "reporterId" TEXT NOT NULL,
        "reason" TEXT NOT NULL,
        "kind" TEXT NOT NULL,
        "cancelsOrder" BOOLEAN NOT NULL DEFAULT false,
        "guiltyUserId" TEXT,
        "penaltyPercent" INTEGER NOT NULL DEFAULT 0,
        "penaltyAmount" INTEGER NOT NULL DEFAULT 0,
        "waitAmount" INTEGER NOT NULL DEFAULT 0,
        "text" TEXT NOT NULL,
        "status" TEXT NOT NULL DEFAULT 'pending',
        "responseText" TEXT,
        "respondedAt" TIMESTAMP(3),
        "complaintId" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "OrderIncident_pkey" PRIMARY KEY ("id")
      )`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "OrderIncident_orderId_idx" ON "OrderIncident"("orderId")`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "OrderIncident_guiltyUserId_status_idx" ON "OrderIncident"("guiltyUserId", "status")`);
      await prisma.$executeRawUnsafe(`ALTER TABLE "OrderIncident" ADD COLUMN IF NOT EXISTS "alertConfirmed" BOOLEAN`);
      await prisma.$executeRawUnsafe(`ALTER TABLE "OrderIncident" ADD COLUMN IF NOT EXISTS "alertCheck" TEXT`);
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "IncidentFile" (
        "id" TEXT NOT NULL,
        "incidentId" TEXT NOT NULL,
        "orderId" TEXT NOT NULL,
        "uploaderId" TEXT NOT NULL,
        "name" TEXT NOT NULL,
        "mime" TEXT NOT NULL,
        "size" INTEGER NOT NULL,
        "data" BYTEA NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "IncidentFile_pkey" PRIMARY KEY ("id")
      )`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "IncidentFile_incidentId_idx" ON "IncidentFile"("incidentId")`);
    })().catch((e) => {
      schemaReady = null; // наступного разу спробуємо знову
      throw e;
    });
  }
  return schemaReady;
}

export async function listIncidents(orderId: string) {
  await ensureIncidentSchema();
  const [items, files] = await Promise.all([
    prisma.orderIncident.findMany({ where: { orderId }, orderBy: { createdAt: "asc" } }),
    // Без самих даних файлів — лише опис; файл віддається окремим запитом
    prisma.incidentFile.findMany({
      where: { orderId },
      orderBy: { createdAt: "asc" },
      select: { id: true, incidentId: true, uploaderId: true, name: true, mime: true, size: true, createdAt: true },
    }),
  ]);
  return items.map((i) => ({ ...i, files: files.filter((f) => f.incidentId === i.id) }));
}

// ---------- Фото і документи-підтвердження ----------
export const FILE_MAX_BYTES = 3 * 1024 * 1024;
export const FILES_PER_USER = 5;

/** Тип файлу визначаємо за вмістом, а не за назвою */
function sniffMime(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "application/pdf";
  return null;
}

export async function addIncidentFile(
  userId: string,
  orderId: string,
  incidentId: string,
  file: { name: string; bytes: Uint8Array }
): Promise<FlowResult & { file?: any }> {
  await ensureIncidentSchema();
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { customerId: true, carrierId: true } });
  if (!order || (order.customerId !== userId && order.carrierId !== userId)) return fail(404, "Замовлення не знайдено");
  const inc = await prisma.orderIncident.findUnique({ where: { id: incidentId }, select: { orderId: true } });
  if (!inc || inc.orderId !== orderId) return fail(404, "Заявку не знайдено");

  if (file.bytes.length === 0) return fail(409, "Порожній файл");
  if (file.bytes.length > FILE_MAX_BYTES) return fail(409, "Файл завеликий (до 3 МБ)");
  const mime = sniffMime(file.bytes);
  if (!mime) return fail(409, "Можна лише фото (JPG, PNG, WEBP) або PDF");
  const count = await prisma.incidentFile.count({ where: { incidentId, uploaderId: userId } });
  if (count >= FILES_PER_USER) return fail(409, `Не більше ${FILES_PER_USER} файлів до однієї заявки`);

  const name = file.name.replace(/[^\wа-яА-ЯіїєґІЇЄҐ .-]/g, "").slice(0, 80) || (mime === "application/pdf" ? "document.pdf" : "photo.jpg");
  const created = await prisma.incidentFile.create({
    data: { incidentId, orderId, uploaderId: userId, name, mime, size: file.bytes.length, data: Buffer.from(file.bytes) },
    select: { id: true, incidentId: true, uploaderId: true, name: true, mime: true, size: true, createdAt: true },
  });
  return { ok: true, message: "Файл додано", file: created };
}

/** Файл — лише сторонам замовлення і адміністратору */
export async function getIncidentFile(user: { id: string; role: string }, fileId: string) {
  await ensureIncidentSchema();
  const f = await prisma.incidentFile.findUnique({ where: { id: fileId } });
  if (!f) return null;
  if (user.role !== "ADMIN") {
    const order = await prisma.order.findUnique({ where: { id: f.orderId }, select: { customerId: true, carrierId: true } });
    if (!order || (order.customerId !== user.id && order.carrierId !== user.id)) return null;
  }
  return f;
}

/** Області маршруту і поточного місця водія — для перевірки тривог */
async function routeOblasts(order: { carrierId: string; cargo: { fromLat: number | null; fromLng: number | null; toLat: number | null; toLng: number | null } }) {
  const points: { lat: number; lng: number }[] = [];
  const c = order.cargo;
  if (c.fromLat != null && c.fromLng != null) points.push({ lat: c.fromLat, lng: c.fromLng });
  if (c.toLat != null && c.toLng != null) points.push({ lat: c.toLat, lng: c.toLng });
  const carrier = await prisma.user.findUnique({
    where: { id: order.carrierId },
    select: { gpsEnabled: true, lastLat: true, lastLng: true, locationAt: true },
  });
  if (carrier?.gpsEnabled && carrier.lastLat != null && carrier.lastLng != null && carrier.locationAt && Date.now() - carrier.locationAt.getTime() < 60 * 60_000) {
    points.push({ lat: carrier.lastLat, lng: carrier.lastLng });
  }
  const names = await Promise.all(points.map((p) => oblastOf(p).catch(() => null)));
  return [...new Set(names.filter(Boolean) as string[])];
}

/** Повідомити про зрив або воєнні обставини */
export async function reportIncident(
  userId: string,
  orderId: string,
  input: { reason: string; cancel?: boolean; text: string }
): Promise<FlowResult & { incident?: any }> {
  await ensureIncidentSchema();
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { cargo: { select: { loadingDate: true, fromCity: true, toCity: true, fromLat: true, fromLng: true, toLat: true, toLng: true } } },
  });
  if (!order || (order.customerId !== userId && order.carrierId !== userId)) return fail(404, "Замовлення не знайдено");

  const rule = INCIDENT_RULES[input.reason];
  if (!rule) return fail(409, "Невідома причина");
  const side: Side = order.carrierId === userId ? "carrier" : "customer";
  if (rule.by !== "any" && rule.by !== side) return fail(403, "Про цю ситуацію повідомляє інша сторона замовлення");
  if (!rule.statuses.includes(order.status)) return fail(409, "На цьому етапі замовлення ця причина недоступна");

  // «Авто не прибуло» — не раніше дня завантаження
  if (input.reason === "NO_SHOW" && Date.now() < new Date(order.cargo.loadingDate).getTime()) {
    return fail(409, "Повідомити, що авто не прибуло, можна з дня завантаження");
  }
  // Не більше однієї відкритої (без відповіді) заявки від тієї ж сторони на ту ж причину
  const dup = await prisma.orderIncident.findFirst({ where: { orderId, reporterId: userId, reason: input.reason, status: "pending" } });
  if (dup) return fail(409, "Ви вже повідомили про цю ситуацію — чекаємо відповіді іншої сторони");

  const cancels = rule.cancel === "always" || (rule.cancel === "optional" && Boolean(input.cancel));
  const guiltyUserId = rule.guilty ? (rule.guilty === "carrier" ? order.carrierId : order.customerId) : null;
  const percent = rule.kind === "DISRUPTION" ? effectivePercent(input.reason, order.cargo.loadingDate) : 0;
  const penaltyAmount = penaltyFromPercent(order.finalPrice, percent);

  // Скасування зупиняє таймер простою. Простій оплачує винна сторона-замовник; при форс-мажорі — не оплачується.
  const now = new Date();
  const timing: Record<string, Date> = {};
  let waitAmount = 0;
  if (cancels) {
    if (order.loadingArrivedAt && !order.loadingDoneAt) timing.loadingDoneAt = now;
    if (order.unloadingArrivedAt && !order.unloadingDoneAt) timing.unloadingDoneAt = now;
    if (rule.guilty === "customer" && order.loadingArrivedAt) {
      waitAmount = calcWait({ startedAt: order.loadingArrivedAt, endedAt: order.loadingDoneAt ?? now }, order.waitRatePerHour).charge;
    }
  }
  // Хто сам визнає свою вину — заявка одразу погоджена
  const selfGuilty = guiltyUserId === userId;

  const incident = await prisma.$transaction(async (tx) => {
    if (cancels) {
      const res = await tx.order.updateMany({
        where: { id: orderId, status: order.status },
        data: {
          status: "CANCELLED",
          ...timing,
          waitCharge: rule.kind === "FORCE_MAJEURE" ? 0 : finishedWaitCharge({ ...order, ...timing }),
        },
      });
      if (res.count === 0) return null;
      await tx.cargo.update({ where: { id: order.cargoId }, data: { status: "CANCELLED" } });
      if (order.vehicleId) await freeVehicle(tx, order.vehicleId, orderId);
    }
    const created = await tx.orderIncident.create({
      data: {
        orderId,
        reporterId: userId,
        reason: input.reason,
        kind: rule.kind,
        cancelsOrder: cancels,
        guiltyUserId,
        penaltyPercent: percent,
        penaltyAmount,
        waitAmount,
        text: input.text,
        status: selfGuilty ? "accepted" : "pending",
        respondedAt: selfGuilty ? now : null,
      },
    });
    await tx.orderEvent.create({
      data: {
        orderId,
        status: cancels ? "CANCELLED" : (order.status as any),
        actorId: userId,
        note: `${rule.kind === "FORCE_MAJEURE" ? "Форс-мажор" : "Зрив"}: ${rule.label}${cancels ? " — перевезення скасовано" : " — затримка"}`,
      },
    });
    return created;
  });
  if (!incident) return fail(409, "Статус замовлення вже змінено, оновіть сторінку");

  // Тривога / обстріл — автоматична перевірка через alerts.in.ua (за останні 3 години)
  let alertLine = "";
  if (input.reason === "AIR_ALERT" || input.reason === "WAR_DAMAGE") {
    try {
      const check = await checkAlerts(await routeOblasts(order), new Date(Date.now() - 3 * 3600_000));
      if (check) {
        await prisma.orderIncident.update({ where: { id: incident.id }, data: { alertConfirmed: check.confirmed, alertCheck: check.details } });
        incident.alertConfirmed = check.confirmed;
        incident.alertCheck = check.details;
        alertLine = check.confirmed ? `✅ Тривогу підтверджено (alerts.in.ua): ${esc(check.details)}` : `❔ ${esc(check.details)}`;
      }
    } catch (e) {
      console.error("Перевірка тривог:", e);
    }
  }

  // Іншій стороні — в Telegram
  const other = side === "carrier" ? order.customerId : order.carrierId;
  const who = side === "carrier" ? "Перевізник" : "Замовник";
  const route = `${esc(order.cargo.fromCity)} → ${esc(order.cargo.toCity)}`;
  const money = penaltyAmount + waitAmount;
  const lines = [
    `${rule.kind === "FORCE_MAJEURE" ? "⚠️ <b>Форс-мажор" : "🚫 <b>Зрив перевезення"}: ${esc(rule.label)}</b>`,
    route,
    `${who}: ${esc(input.text.slice(0, 300))}`,
    cancels ? "Перевезення скасовано." : "Перевезення продовжується із затримкою.",
    alertLine,
    money > 0
      ? guiltyUserId === other
        ? `💸 Компенсація з вашого боку: <b>${money} грн</b>`
        : `💸 Компенсація вам: <b>${money} грн</b>`
      : "",
    selfGuilty ? "" : `Не згодні — оскаржте протягом ${AUTO_ACCEPT_HOURS} год, інакше заявку буде погоджено.`,
  ].filter(Boolean);
  await notifyUser(other, lines.join("\n"), [[{ text: "🔗 Відкрити замовлення", url: `${appUrl()}/uk/dashboard/my-orders/${orderId}` }]]).catch(() => {});

  if (selfGuilty) await checkStrikes(userId);
  return { ok: true, message: cancels ? "Перевезення скасовано" : "Повідомлення надіслано", incident };
}

/** Інша сторона погоджується або оскаржує */
export async function respondIncident(
  userId: string,
  orderId: string,
  incidentId: string,
  input: { accept: boolean; text?: string | null }
): Promise<FlowResult> {
  await ensureIncidentSchema();
  const inc = await prisma.orderIncident.findUnique({ where: { id: incidentId } });
  if (!inc || inc.orderId !== orderId) return fail(404, "Заявку не знайдено");
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { customerId: true, carrierId: true } });
  if (!order || (order.customerId !== userId && order.carrierId !== userId)) return fail(404, "Замовлення не знайдено");
  if (inc.reporterId === userId) return fail(403, "Відповідає інша сторона");
  if (inc.status !== "pending") return fail(409, "На цю заявку вже відповіли");
  if (!input.accept && !input.text?.trim()) return fail(409, "Опишіть, чому ви не згодні");

  const rule = INCIDENT_RULES[inc.reason];
  let complaintId: string | null = null;
  if (!input.accept) {
    const c = await prisma.complaint.create({
      data: {
        authorId: userId,
        targetUserId: inc.reporterId,
        orderId,
        type: "ORDER_ISSUE",
        text: `Оскарження: «${rule?.label ?? inc.reason}». ${input.text!.trim()}`.slice(0, 2000),
      },
    });
    complaintId = c.id;
  }
  const res = await prisma.orderIncident.updateMany({
    where: { id: incidentId, status: "pending" },
    data: { status: input.accept ? "accepted" : "disputed", responseText: input.text?.trim() || null, respondedAt: new Date(), complaintId },
  });
  if (res.count === 0) return fail(409, "На цю заявку вже відповіли");

  await notifyUser(
    inc.reporterId,
    input.accept
      ? `✅ Інша сторона погодилась: <b>${esc(rule?.label)}</b>`
      : `⚖️ Інша сторона оскаржила: <b>${esc(rule?.label)}</b>\nРозгляне адміністрація.`,
    [[{ text: "🔗 Відкрити замовлення", url: `${appUrl()}/uk/dashboard/my-orders/${orderId}` }]]
  ).catch(() => {});
  if (input.accept && inc.guiltyUserId) await checkStrikes(inc.guiltyUserId);
  return { ok: true, message: input.accept ? "Погоджено" : "Оскарження передано адміністрації" };
}

/**
 * Зриви з вини користувача, що зараховуються в репутацію:
 * погоджені; без відповіді понад 48 год; оскаржені, але скаргу відхилено адміністрацією.
 */
export async function guiltyCounts(userIds: string[], since?: Date) {
  const result = new Map<string, number>();
  if (userIds.length === 0) return result;
  await ensureIncidentSchema();
  const rows = await prisma.orderIncident.findMany({
    where: { guiltyUserId: { in: userIds }, kind: "DISRUPTION", ...(since ? { createdAt: { gte: since } } : {}) },
    select: { guiltyUserId: true, status: true, createdAt: true, complaintId: true },
  });
  const complaintIds = rows.map((r) => r.complaintId).filter(Boolean) as string[];
  const rejected = new Set(
    complaintIds.length
      ? (await prisma.complaint.findMany({ where: { id: { in: complaintIds }, status: "REJECTED" }, select: { id: true } })).map((c) => c.id)
      : []
  );
  const cutoff = Date.now() - AUTO_ACCEPT_HOURS * 3600_000;
  for (const r of rows) {
    const counts =
      r.status === "accepted" ||
      (r.status === "pending" && r.createdAt.getTime() < cutoff) ||
      (r.status === "disputed" && r.complaintId && rejected.has(r.complaintId));
    if (counts && r.guiltyUserId) result.set(r.guiltyUserId, (result.get(r.guiltyUserId) ?? 0) + 1);
  }
  return result;
}

/** 3 зриви з власної вини за 30 днів — сигнал адміністрації (блокує вручну, якщо треба) */
async function checkStrikes(userId: string) {
  try {
    const n = (await guiltyCounts([userId], new Date(Date.now() - 30 * 24 * 3600_000))).get(userId) ?? 0;
    if (n >= STRIKES_LIMIT) {
      const u = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true } });
      await alertOwner(`Зриви: ${u?.name ?? ""} (${u?.email ?? userId}) — ${n} за 30 днів`, new Error("Перевірте акаунт і за потреби заблокуйте"));
    }
  } catch (e) {
    console.error("checkStrikes:", e);
  }
}
