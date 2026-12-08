import { getCurrentUser, unauthorized, notFound, serverError } from "../../../../lib/api";
import { getIncidentFile } from "../../../../lib/incidentFlow";

// Перегляд фото / документа — лише сторонам замовлення і адміністратору
export async function GET(req: Request, { params }: { params: Promise<{ fileId: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const { fileId } = await params;
    const f = await getIncidentFile(user, fileId);
    if (!f) return notFound();
    const isPdf = f.mime === "application/pdf";
    return new Response(new Uint8Array(f.data), {
      headers: {
        "Content-Type": f.mime,
        "Content-Length": String(f.size),
        "Content-Disposition": `${isPdf ? "attachment" : "inline"}; filename="${encodeURIComponent(f.name)}"`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error) {
    return serverError("Файл підтвердження:", error);
  }
}
