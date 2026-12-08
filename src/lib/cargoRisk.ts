// «Зона ризику» — вантаж, маршрут якого проходить через зону бойових дій.
// Перевізник бачить позначку заздалегідь і може відмовитися до завантаження без штрафу.
import { prisma } from "./db";

let schemaReady: Promise<void> | null = null;
export function ensureCargoRiskSchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "CargoRisk" (
        "cargoId" TEXT NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "CargoRisk_pkey" PRIMARY KEY ("cargoId")
      )`);
    })().catch((e) => {
      schemaReady = null;
      throw e;
    });
  }
  return schemaReady;
}

export async function setCargoRisk(cargoId: string, on: boolean) {
  await ensureCargoRiskSchema();
  if (on) await prisma.cargoRisk.upsert({ where: { cargoId }, create: { cargoId }, update: {} });
  else await prisma.cargoRisk.deleteMany({ where: { cargoId } });
}

/** Які з вантажів позначені «Зона ризику». Помилка бази не ламає списки — просто без позначок. */
export async function riskSet(cargoIds: string[]): Promise<Set<string>> {
  if (cargoIds.length === 0) return new Set();
  try {
    await ensureCargoRiskSchema();
    const rows = await prisma.cargoRisk.findMany({ where: { cargoId: { in: cargoIds } }, select: { cargoId: true } });
    return new Set(rows.map((r) => r.cargoId));
  } catch (e) {
    console.error("riskSet:", e);
    return new Set();
  }
}

/** Додає поле riskZone до кожного вантажу списку */
export async function withRisk<T extends { id: string }>(cargos: T[]): Promise<(T & { riskZone: boolean })[]> {
  const set = await riskSet(cargos.map((c) => c.id));
  return cargos.map((c) => ({ ...c, riskZone: set.has(c.id) }));
}
