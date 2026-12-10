"use client";
import { useCallback, useEffect, useState } from "react";

const KINDS: [string, string][] = [
  ["CONTRACT", "Договір-заявка"],
  ["TTN", "ТТН"],
  ["CMR", "CMR"],
  ["INVOICE", "Рахунок"],
  ["ACT", "Акт виконаних робіт"],
  ["POWER", "Довіреність"],
  ["OTHER", "Інше"],
];
const kindLabel = (k: string) => KINDS.find(([v]) => v === k)?.[1] || k;

/** Фото стискаємо в браузері (до 2000 px, JPEG) — документ лишається читабельним, а вантажиться швидко */
async function prepareFile(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.82));
    return blob ? new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} МБ` : `${Math.max(1, Math.round(n / 1024))} КБ`);

export function OrderDocuments({ order, myId }: { order: any; myId: string }) {
  const [docs, setDocs] = useState<any[] | null>(null);
  const [kind, setKind] = useState(order?.cargo?.mode === "DOCUMENTS" ? "CONTRACT" : "TTN");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    fetch(`/api/orders/${order.id}/documents`).then((r) => (r.ok ? r.json() : [])).then(setDocs).catch(() => setDocs([]));
  }, [order.id]);
  useEffect(() => {
    load();
  }, [load]);

  if (order.status === "CARRIER_SELECTED") return null;
  const otherName = order.customerId === myId ? order.carrier?.name : order.customer?.name;

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setError("");
    setBusy(true);
    for (const f of Array.from(files)) {
      const fd = new FormData();
      fd.append("kind", kind);
      fd.append("file", await prepareFile(f));
      const res = await fetch(`/api/orders/${order.id}/documents`, { method: "POST", body: fd }).catch(() => null);
      if (!res || !res.ok) {
        const d = res ? await res.json().catch(() => ({})) : {};
        setError(`${f.name}: ${d.error || "не вдалося завантажити"}`);
        break;
      }
    }
    setBusy(false);
    load();
  };

  const remove = async (id: string) => {
    if (!confirm("Видалити документ?")) return;
    const res = await fetch(`/api/documents/${id}`, { method: "DELETE" });
    if (!res.ok) setError((await res.json().catch(() => ({}))).error || "Не вдалося видалити");
    load();
  };

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 mb-6">
      <h2 className="text-xl font-bold text-blue-400 mb-1">📄 Документи</h2>
      <p className="text-zinc-500 text-sm mb-4">Фото або PDF: договір, ТТН, CMR, рахунок, акт. Бачите лише ви і {otherName || "інша сторона"}.</p>

      {docs && docs.length > 0 ? (
        <ul className="space-y-2 mb-4">
          {docs.map((d) => (
            <li key={d.id} className="flex items-center gap-3 rounded-xl bg-zinc-800/60 px-3 py-2">
              {d.mime.startsWith("image/") ? (
                <a href={`/api/documents/${d.id}`} target="_blank" rel="noreferrer" className="shrink-0">
                  <img src={`/api/documents/${d.id}`} alt="" className="w-12 h-12 object-cover rounded-lg" />
                </a>
              ) : (
                <span className="shrink-0 w-12 h-12 rounded-lg bg-red-500/20 text-red-300 font-bold flex items-center justify-center text-xs">PDF</span>
              )}
              <div className="flex-1 min-w-0">
                <p className="text-white text-sm font-bold">{kindLabel(d.kind)}</p>
                <p className="text-zinc-400 text-xs truncate">
                  {d.name} · {kb(d.size)} · {d.uploaderId === myId ? "ви" : otherName || "інша сторона"},{" "}
                  {new Date(d.createdAt).toLocaleDateString("uk-UA", { day: "2-digit", month: "2-digit" })}
                </p>
              </div>
              <a href={`/api/documents/${d.id}?download=1`} className="text-blue-400 text-sm hover:underline">Завантажити</a>
              {d.uploaderId === myId && order.status !== "COMPLETED" && (
                <button onClick={() => remove(d.id)} className="text-zinc-500 hover:text-red-400 text-lg leading-none px-1" aria-label="Видалити">×</button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        docs && <p className="text-zinc-400 text-sm mb-4">Документів ще немає.</p>
      )}

      {order.status !== "COMPLETED" && (
        <div className="flex flex-wrap items-center gap-2">
          <select value={kind} onChange={(e) => setKind(e.target.value)} className="bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-white text-sm">
            {KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <label className={`px-4 py-2.5 rounded-xl font-bold text-sm cursor-pointer ${busy ? "bg-zinc-700 text-zinc-400" : "bg-blue-600 hover:bg-blue-700 text-white"}`}>
            {busy ? "Завантажуємо…" : "📎 Додати файл"}
            <input type="file" accept="image/*,application/pdf" multiple className="hidden" disabled={busy} onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
          </label>
          <span className="text-zinc-500 text-xs">Фото документа з телефону теж підходить.</span>
        </div>
      )}
      {error && <p className="text-red-400 text-sm mt-3">{error}</p>}
    </div>
  );
}
