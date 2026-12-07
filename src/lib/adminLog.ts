import { prisma } from "./db";

/** Запис у журнал дій адміністратора */
export function logAdmin(adminId: string, action: string, targetType: string, targetId: string, note?: string | null) {
  return prisma.adminAction.create({ data: { adminId, action, targetType, targetId, note: note ?? null } });
}
