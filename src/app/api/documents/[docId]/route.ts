import { NextResponse } from "next/server";
import { getCurrentUser, unauthorized, notFound, conflict, serverError } from "../../../../lib/api";
import { deleteDoc, getDoc } from "../../../../lib/orderDocs";

// Перегляд / завантаження документа — лише сторонам замовлення і адміністратору
export async function GET(req: Request, { params }: { params: Promise<{ docId: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const d = await getDoc(user, (await params).docId);
    if (!d) return notFound();
    const download = new URL(req.url).searchParams.get("download") === "1" || d.mime === "application/pdf";
    return new Response(new Uint8Array(d.data), {
      headers: {
        "Content-Type": d.mime,
        "Content-Length": String(d.size),
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(d.name)}`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (e) {
    return serverError("Документ:", e);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ docId: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const r = await deleteDoc(user.id, (await params).docId);
    if (!r.ok) return r.error === "Документ не знайдено" ? notFound(r.error) : conflict(r.error!);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return serverError("Видалення документа:", e);
  }
}
