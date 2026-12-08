import { NextResponse } from "next/server";
import { getCurrentUser, unauthorized, notFound, forbidden, conflict, badRequest, serverError } from "../../../../../../../lib/api";
import { addIncidentFile } from "../../../../../../../lib/incidentFlow";

// Фото чи документ-підтвердження до заявки (будь-яка сторона замовлення)
export async function POST(req: Request, { params }: { params: Promise<{ id: string; incidentId: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const { id, incidentId } = await params;

    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!file || typeof file === "string") return badRequest("Оберіть файл");
    const bytes = new Uint8Array(await file.arrayBuffer());

    const r = await addIncidentFile(user.id, id, incidentId, { name: file.name || "file", bytes });
    if (!r.ok) return r.status === 404 ? notFound(r.error) : r.status === 403 ? forbidden(r.error) : conflict(r.error!);
    return NextResponse.json({ message: r.message, file: r.file });
  } catch (error) {
    return serverError("Завантаження підтвердження:", error);
  }
}
