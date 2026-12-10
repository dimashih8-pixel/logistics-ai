import { NextResponse } from "next/server";
import { getCurrentUser, unauthorized, notFound, conflict, badRequest, serverError } from "../../../../../lib/api";
import { addDoc, listDocs } from "../../../../../lib/orderDocs";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const docs = await listDocs(user, (await params).id);
    if (!docs) return notFound();
    return NextResponse.json(docs);
  } catch (e) {
    return serverError("Документи замовлення:", e);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorized();
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!file || typeof file === "string") return badRequest("Оберіть файл");
    const r = await addDoc(user.id, (await params).id, String(form?.get("kind") || ""), {
      name: file.name || "file",
      bytes: new Uint8Array(await file.arrayBuffer()),
    });
    if (!r.ok) return r.status === 404 ? notFound(r.error) : conflict(r.error!);
    return NextResponse.json({ doc: r.doc });
  } catch (e) {
    return serverError("Завантаження документа:", e);
  }
}
