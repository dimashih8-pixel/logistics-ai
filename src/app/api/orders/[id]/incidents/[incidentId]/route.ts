import { NextResponse } from "next/server";
import { getCurrentUser, unauthorized, notFound, forbidden, conflict, validationError, serverError } from "../../../../../../lib/api";
import { incidentRespondSchema } from "../../../../../../lib/validation";
import { respondIncident } from "../../../../../../lib/incidentFlow";

// Інша сторона погоджується із заявкою або оскаржує її
export async function POST(req: Request, { params }: { params: Promise<{ id: string; incidentId: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const parsed = incidentRespondSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { id, incidentId } = await params;

    const r = await respondIncident(user.id, id, incidentId, { accept: Boolean(parsed.data.accept), text: parsed.data.text ?? null });
    if (!r.ok) return r.status === 404 ? notFound(r.error) : r.status === 403 ? forbidden(r.error) : conflict(r.error!);
    return NextResponse.json({ message: r.message });
  } catch (error) {
    return serverError("Відповідь на заявку про зрив:", error);
  }
}
