import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";
import { requireAdmin, badRequest, notFound, serverError } from "../../../../lib/api";
import { ensureTelegramSchema, notifyUser, appUrl } from "../../../../lib/telegram";
import { logAdmin } from "../../../../lib/adminLog";

// Заявки на перевірку, що чекають рішення
export async function GET() {
  try {
    const { error } = await requireAdmin();
    if (error) return error;
    await ensureTelegramSchema();
    const requests = await prisma.verificationRequest.findMany({ where: { status: "pending" }, orderBy: { createdAt: "asc" } });
    const users = await prisma.user.findMany({
      where: { id: { in: requests.map((r) => r.userId) } },
      select: { id: true, name: true, email: true, phone: true, role: true, createdAt: true },
    });
    const byId = new Map(users.map((u) => [u.id, u]));
    return NextResponse.json(requests.map((r) => ({ ...r, user: byId.get(r.userId) ?? null })));
  } catch (e) {
    return serverError("admin verification:", e);
  }
}

// Схвалити / відхилити
export async function PATCH(req: Request) {
  try {
    const { user: admin, error } = await requireAdmin();
    if (error) return error;
    await ensureTelegramSchema();
    const b = await req.json().catch(() => ({}));
    const action = b.action === "approve" ? "approve" : b.action === "reject" ? "reject" : null;
    const note = String(b.note || "").trim().slice(0, 300);
    if (!action) return badRequest("Невідома дія");
    if (note.length < 3) return badRequest(action === "approve" ? "Опишіть, що саме перевірено" : "Вкажіть причину відмови");

    const r = await prisma.verificationRequest.findUnique({ where: { id: String(b.id || "") } });
    if (!r) return notFound("Заявку не знайдено");

    if (action === "approve") {
      await prisma.$transaction([
        prisma.user.update({ where: { id: r.userId }, data: { isVerified: true, verifiedAt: new Date(), verifiedNote: note } }),
        prisma.verificationRequest.update({ where: { id: r.id }, data: { status: "approved", adminNote: note, updatedAt: new Date() } }),
      ]);
      await notifyUser(r.userId, "✅ <b>Ваш акаунт перевірено!</b>\nТепер біля вашого імені показується значок «Перевірений» — вам більше довіряють.").catch(() => {});
    } else {
      await prisma.verificationRequest.update({ where: { id: r.id }, data: { status: "rejected", adminNote: note, updatedAt: new Date() } });
      await notifyUser(r.userId, `❌ Перевірку не пройдено: ${note}\nВиправте дані й подайте заявку ще раз у кабінеті.`, [
        [{ text: "Відкрити кабінет", url: `${appUrl()}/uk/dashboard` }],
      ]).catch(() => {});
    }
    await logAdmin(admin!.id, `verification_${action}`, "user", r.userId, note);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return serverError("admin verification patch:", e);
  }
}
