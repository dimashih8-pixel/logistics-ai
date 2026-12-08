import { NextResponse } from "next/server";
import { prisma } from "../../../../../lib/db";
import { getCurrentUser, unauthorized, notFound, forbidden, conflict, validationError, serverError } from "../../../../../lib/api";
import { incidentSchema } from "../../../../../lib/validation";
import { listIncidents, reportIncident } from "../../../../../lib/incidentFlow";

// Заявки про зрив / форс-мажор по замовленню
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const { id } = await params;
    const order = await prisma.order.findUnique({ where: { id }, select: { customerId: true, carrierId: true } });
    if (!order || (order.customerId !== user.id && order.carrierId !== user.id && user.role !== "ADMIN")) return notFound();
    return NextResponse.json(await listIncidents(id));
  } catch (error) {
    return serverError("Заявки про зрив:", error);
  }
}

// Повідомити про зрив або воєнні обставини
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const parsed = incidentSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { id } = await params;

    const r = await reportIncident(user.id, id, { reason: String(parsed.data.reason), cancel: parsed.data.cancel, text: String(parsed.data.text) });
    if (!r.ok) return r.status === 404 ? notFound(r.error) : r.status === 403 ? forbidden(r.error) : conflict(r.error!);
    return NextResponse.json({ message: r.message, incident: r.incident });
  } catch (error) {
    return serverError("Повідомлення про зрив:", error);
  }
}
