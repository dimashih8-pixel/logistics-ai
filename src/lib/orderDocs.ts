// Документи замовлення: обидві сторони завантажують фото/PDF; бачать лише сторони і адміністратор.
import { prisma } from "./db";
import { appUrl, esc, notifyUser } from "./telegram";

export const DOC_KINDS: Record<string, string> = {
  CONTRACT: "Договір-заявка",
  TTN: "ТТН",
  CMR: "CMR",
  INVOICE: "Рахунок",
  ACT: "Акт виконаних робіт",
  POWER: "Довіреність",
  OTHER: "Інше",
};
export const DOC_MAX_BYTES = 5 * 1024 * 1024;
export const DOCS_PER_ORDER = 20;

let ready: Promise<void> | null = null;
export function ensureDocsSchema() {
  if (!ready) {
    ready = (async () => {
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "OrderDocument" (
        "id" TEXT NOT NULL, "orderId" TEXT NOT NULL, "uploaderId" TEXT NOT NULL, "kind" TEXT NOT NULL,
        "name" TEXT NOT NULL, "mime" TEXT NOT NULL, "size" INTEGER NOT NULL, "data" BYTEA NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "OrderDocument_pkey" PRIMARY KEY ("id"))`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "OrderDocument_orderId_idx" ON "OrderDocument"("orderId")`);
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

/** Тип файлу — за вмістом, а не за назвою */
function sniffMime(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "application/pdf";
  return null;
}

async function party(userId: string, orderId: string, role?: string) {
  const o = await prisma.order.findUnique({
    where: { id: orderId },
    select: { customerId: true, carrierId: true, status: true, cargo: { select: { fromCity: true, toCity: true } } },
  });
  if (!o) return null;
  if (role !== "ADMIN" && o.customerId !== userId && o.carrierId !== userId) return null;
  return o;
}

const META = { id: true, uploaderId: true, kind: true, name: true, mime: true, size: true, createdAt: true } as const;

export async function listDocs(user: { id: string; role: string }, orderId: string) {
  await ensureDocsSchema();
  if (!(await party(user.id, orderId, user.role))) return null;
  return prisma.orderDocument.findMany({ where: { orderId }, orderBy: { createdAt: "asc" }, select: META });
}

export async function addDoc(userId: string, orderId: string, kind: string, file: { name: string; bytes: Uint8Array }) {
  await ensureDocsSchema();
  const o = await party(userId, orderId);
  if (!o) return { ok: false, status: 404 as const, error: "Замовлення не знайдено" };
  if (o.status === "CARRIER_SELECTED") return { ok: false, status: 409 as const, error: "Документи — після підтвердження замовлення" };
  if (!DOC_KINDS[kind]) return { ok: false, status: 409 as const, error: "Оберіть тип документа" };
  if (!file.bytes.length) return { ok: false, status: 409 as const, error: "Порожній файл" };
  if (file.bytes.length > DOC_MAX_BYTES) return { ok: false, status: 409 as const, error: "Файл завеликий (до 5 МБ)" };
  const mime = sniffMime(file.bytes);
  if (!mime) return { ok: false, status: 409 as const, error: "Можна лише фото (JPG, PNG, WEBP) або PDF" };
  if ((await prisma.orderDocument.count({ where: { orderId } })) >= DOCS_PER_ORDER) {
    return { ok: false, status: 409 as const, error: `Не більше ${DOCS_PER_ORDER} документів у замовленні` };
  }
  const name = file.name.replace(/[^\wа-яА-ЯіїєґІЇЄҐ .-]/g, "").slice(0, 80) || (mime === "application/pdf" ? "document.pdf" : "photo.jpg");
  const doc = await prisma.orderDocument.create({
    data: { orderId, uploaderId: userId, kind, name, mime, size: file.bytes.length, data: Buffer.from(file.bytes) },
    select: META,
  });

  // Іншій стороні — сповіщення
  const other = o.customerId === userId ? o.carrierId : o.customerId;
  await notifyUser(
    other,
    `📄 <b>Новий документ у замовленні</b>\n${esc(o.cargo.fromCity)} → ${esc(o.cargo.toCity)}\n${DOC_KINDS[kind]}: ${esc(name)}`,
    [[{ text: "🔗 Відкрити замовлення", url: `${appUrl()}/uk/dashboard/my-orders/${orderId}` }]]
  ).catch(() => {});
  return { ok: true, doc };
}

/** Видалити може лише той, хто завантажив, поки рейс не завершено */
export async function deleteDoc(userId: string, docId: string) {
  await ensureDocsSchema();
  const d = await prisma.orderDocument.findUnique({ where: { id: docId }, select: { uploaderId: true, orderId: true } });
  if (!d || d.uploaderId !== userId) return { ok: false, error: "Документ не знайдено" };
  const o = await prisma.order.findUnique({ where: { id: d.orderId }, select: { status: true } });
  if (o?.status === "COMPLETED") return { ok: false, error: "Замовлення завершено — документи вже не змінюються" };
  await prisma.orderDocument.delete({ where: { id: docId } });
  return { ok: true };
}

export async function getDoc(user: { id: string; role: string }, docId: string) {
  await ensureDocsSchema();
  const d = await prisma.orderDocument.findUnique({ where: { id: docId } });
  if (!d) return null;
  if (!(await party(user.id, d.orderId, user.role))) return null;
  return d;
}
