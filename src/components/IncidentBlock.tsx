"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  INCIDENT_RULES, INCIDENT_STATUS_LABELS, AUTO_ACCEPT_HOURS,
  availableReasons, effectivePercent, penaltyFromPercent,
} from "../lib/incidents";

/** Фото стискаємо в браузері (до 1600 px, JPEG) — щоб швидко вантажилось з мобільного інтернету */
async function prepareFile(file: File): Promise<File> {
  if (file.type === "application/pdf" || !file.type.startsWith("image/")) return file;
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.75));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file; // не вдалося стиснути — надсилаємо як є, сервер перевірить
  }
}

/** Завантажити файли до заявки; повертає текст першої помилки або "" */
async function uploadFiles(orderId: string, incidentId: string, files: File[]) {
  for (const f of files) {
    const fd = new FormData();
    fd.append("file", await prepareFile(f));
    const res = await fetch(`/api/orders/${orderId}/incidents/${incidentId}/files`, { method: "POST", body: fd }).catch(() => null);
    if (!res || !res.ok) {
      const d = res ? await res.json().catch(() => ({})) : {};
      return `${f.name}: ${d.error || "не вдалося завантажити"}`;
    }
  }
  return "";
}

/**
 * Зрив перевезення і воєнні обставини (форс-мажор) у замовленні:
 * кнопка «Проблема з перевезенням», список заявок, відповідь іншої сторони.
 */
export function IncidentBlock({
  order,
  myId,
  onChanged,
}: {
  order: any;
  myId: string;
  onChanged: () => void;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [cancel, setCancel] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);

  const load = useCallback(async () => {
    const res = await fetch(`/api/orders/${order.id}/incidents`).catch(() => null);
    if (res?.ok) setItems(await res.json());
  }, [order.id]);

  useEffect(() => {
    load();
  }, [load, order.status]);

  const isCarrier = myId === order.carrierId;
  const isCustomer = myId === order.customerId;
  if (!isCarrier && !isCustomer && items.length === 0) return null;

  const side = isCarrier ? "carrier" : "customer";
  const reasons = isCarrier || isCustomer ? availableReasons(order.status, side) : [];
  const disruptions = reasons.filter((r) => r.kind === "DISRUPTION");
  const war = reasons.filter((r) => r.kind === "FORCE_MAJEURE");
  const rule = reason ? INCIDENT_RULES[reason] : null;
  const willCancel = rule ? rule.cancel === "always" || (rule.cancel === "optional" && cancel) : false;
  const percent = rule?.kind === "DISRUPTION" ? effectivePercent(reason, order.cargo.loadingDate) : 0;
  const penalty = penaltyFromPercent(order.finalPrice, percent);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rule) return;
    const q = willCancel
      ? "Перевезення буде СКАСОВАНО, машина звільниться. Продовжити?"
      : "Надіслати повідомлення іншій стороні?";
    if (!confirm(q)) return;
    setBusy(true);
    const res = await fetch(`/api/orders/${order.id}/incidents`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason, cancel, text }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBusy(false);
      return alert(data.error || "Помилка");
    }
    const uploadError = files.length && data.incident?.id ? await uploadFiles(order.id, data.incident.id, files) : "";
    setBusy(false);
    if (uploadError) alert(`Заявку надіслано, але файл не додано — ${uploadError}`);
    setOpen(false);
    setReason("");
    setCancel(false);
    setText("");
    setFiles([]);
    await load();
    onChanged();
  };

  const addFiles = async (incId: string, list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    const err = await uploadFiles(order.id, incId, Array.from(list));
    setBusy(false);
    if (err) alert(err);
    await load();
  };

  const respond = async (incId: string, accept: boolean) => {
    const t = replyText[incId] || "";
    if (!accept && !t.trim()) return alert("Опишіть, чому ви не згодні");
    if (!confirm(accept ? "Погодитися із заявкою?" : "Оскаржити? Заявку розгляне адміністрація.")) return;
    setBusy(true);
    const res = await fetch(`/api/orders/${order.id}/incidents/${incId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accept, text: t }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return alert(data.error || "Помилка");
    await load();
  };

  const who = (id: string | null) =>
    id === order.carrierId ? "перевізник" : id === order.customerId ? "замовник" : "";

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="text-xl font-bold text-blue-400">Зрив / форс-мажор</h2>
        {reasons.length > 0 && !open && (
          <button
            onClick={() => setOpen(true)}
            className="bg-red-600/20 hover:bg-red-600/40 text-red-300 px-4 py-2 rounded-xl font-bold text-sm"
          >
            ⚠️ Проблема з перевезенням
          </button>
        )}
      </div>

      {/* Форма */}
      {open && (
        <form onSubmit={submit} className="space-y-3 mb-4">
          <select
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setCancel(false);
            }}
            required
            className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700"
          >
            <option value="">Оберіть, що сталося…</option>
            {disruptions.length > 0 && (
              <optgroup label="Зрив перевезення">
                {disruptions.map((r) => (
                  <option key={r.code} value={r.code}>{r.label}</option>
                ))}
              </optgroup>
            )}
            {war.length > 0 && (
              <optgroup label="Воєнні обставини (без штрафів)">
                {war.map((r) => (
                  <option key={r.code} value={r.code}>{r.label}</option>
                ))}
              </optgroup>
            )}
          </select>

          {rule && (
            <div className="text-sm space-y-2">
              <p className="text-zinc-300">{rule.hint}</p>
              {rule.kind === "DISRUPTION" ? (
                <p className={penalty > 0 ? "text-yellow-300" : "text-green-400"}>
                  {penalty > 0
                    ? `💸 Компенсація: ${penalty} грн (${percent}% ціни) — сплачує ${rule.guilty === "carrier" ? "перевізник замовнику" : "замовник перевізнику"} напряму.`
                    : "Без штрафу — лише позначка в рейтингу."}
                  {rule.guilty === "customer" && order.loadingArrivedAt ? " Плюс простій на завантаженні." : ""}
                </p>
              ) : (
                <p className="text-green-400">Без штрафів для обох сторін.</p>
              )}
              {rule.cancel === "optional" && (
                <div className="flex flex-col gap-1 text-zinc-200">
                  <label className="flex items-center gap-2">
                    <input type="radio" checked={!cancel} onChange={() => setCancel(false)} /> Перевезення продовжується (затримка)
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" checked={cancel} onChange={() => setCancel(true)} /> Перевезення неможливе — скасувати
                  </label>
                </div>
              )}
              {willCancel && <p className="text-red-400 font-bold">Замовлення буде скасовано.</p>}
            </div>
          )}

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            required
            minLength={5}
            maxLength={1000}
            rows={3}
            placeholder="Опишіть, що сталося: де, коли, що підтверджує (фото, скрін тривоги, акт, довідка)…"
            className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none"
          />
          <label className="block text-sm text-zinc-300">
            📎 Фото чи документи (скрін тривоги, фото, акт, довідка) — до 5 файлів:
            <input
              type="file"
              multiple
              accept="image/*,application/pdf"
              onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 5))}
              className="block mt-1 text-zinc-400 text-sm file:mr-3 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:bg-zinc-700 file:text-white"
            />
          </label>
          <p className="text-xs text-zinc-500">
            Повідомляйте протягом 2 годин. Оригінали фото, актів і довідок теж збережіть.
            Правила — в <Link href="/uk/terms" className="text-blue-400 hover:underline">Умовах користування</Link>.
          </p>
          <div className="flex gap-2">
            <button disabled={busy || !rule} className="bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white px-5 py-2 rounded-xl font-bold">
              {willCancel ? "Скасувати перевезення" : "Надіслати"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="bg-zinc-800 hover:bg-zinc-700 text-zinc-200 px-5 py-2 rounded-xl font-bold">
              Закрити
            </button>
          </div>
        </form>
      )}

      {/* Заявки */}
      {items.length === 0 ? (
        !open && <p className="text-zinc-500 text-sm">Перевізник не приїхав, вантаж не відповідає заявці, тривога чи закрита дорога — повідомте тут.</p>
      ) : (
        <ul className="space-y-3">
          {items.map((i) => {
            const r = INCIDENT_RULES[i.reason];
            const total = i.penaltyAmount + i.waitAmount;
            const canAnswer = i.status === "pending" && i.reporterId !== myId && (isCarrier || isCustomer);
            const overdue = i.status === "pending" && Date.now() - new Date(i.createdAt).getTime() > AUTO_ACCEPT_HOURS * 3600_000;
            return (
              <li key={i.id} className="border border-zinc-700 rounded-xl p-4 text-sm space-y-1">
                <p className="text-white font-bold">
                  {i.kind === "FORCE_MAJEURE" ? "⚠️ Форс-мажор" : "🚫 Зрив"}: {r?.label ?? i.reason}
                  {i.cancelsOrder ? <span className="text-red-400"> · перевезення скасовано</span> : <span className="text-zinc-400"> · затримка</span>}
                </p>
                <p className="text-zinc-400">
                  {new Date(i.createdAt).toLocaleString("uk-UA")} · повідомив {who(i.reporterId)}
                </p>
                <p className="text-zinc-200 whitespace-pre-wrap break-words">{i.text}</p>
                {i.kind === "DISRUPTION" && (
                  <p className={total > 0 ? "text-yellow-300" : "text-zinc-400"}>
                    Винна сторона: {who(i.guiltyUserId)}
                    {total > 0
                      ? ` · компенсація ${total} грн${i.waitAmount ? ` (${i.penaltyAmount} грн + простій ${i.waitAmount} грн)` : ""}`
                      : " · без штрафу"}
                  </p>
                )}
                <p className="text-zinc-400">
                  Статус: {overdue ? "Погоджено (без відповіді понад 48 год)" : INCIDENT_STATUS_LABELS[i.status] ?? i.status}
                </p>
                {i.alertCheck && (
                  <p className={i.alertConfirmed ? "text-green-400" : "text-zinc-400"}>
                    {i.alertConfirmed ? "✅ Тривогу підтверджено (alerts.in.ua): " : "❔ "}
                    {i.alertCheck}
                  </p>
                )}
                {i.responseText && <p className="text-zinc-300">Відповідь: {i.responseText}</p>}

                {/* Підтвердження: фото і документи */}
                {i.files?.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {i.files.map((f: any) =>
                      f.mime.startsWith("image/") ? (
                        <a key={f.id} href={`/api/incident-files/${f.id}`} target="_blank" rel="noopener noreferrer" title={`${f.name} · ${who(f.uploaderId)}`}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={`/api/incident-files/${f.id}`} alt={f.name} className="w-20 h-20 object-cover rounded-lg border border-zinc-700" />
                        </a>
                      ) : (
                        <a key={f.id} href={`/api/incident-files/${f.id}`} className="px-3 py-2 rounded-lg bg-zinc-800 text-blue-400 hover:underline" title={who(f.uploaderId)}>
                          📄 {f.name}
                        </a>
                      )
                    )}
                  </div>
                )}
                {(isCarrier || isCustomer) && (
                  <label className="inline-block text-blue-400 hover:underline cursor-pointer text-sm">
                    📎 Додати фото / документ
                    <input type="file" multiple accept="image/*,application/pdf" className="hidden" disabled={busy} onChange={(e) => addFiles(i.id, e.target.files)} />
                  </label>
                )}

                {canAnswer && !overdue && (
                  <div className="pt-2 space-y-2">
                    <input
                      value={replyText[i.id] || ""}
                      onChange={(e) => setReplyText((p) => ({ ...p, [i.id]: e.target.value }))}
                      maxLength={1000}
                      placeholder="Коментар (обов'язково, якщо оскаржуєте)"
                      className="w-full p-2 bg-zinc-800 text-white rounded-lg border border-zinc-700"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button disabled={busy} onClick={() => respond(i.id, true)} className="bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white px-4 py-1.5 rounded-lg font-bold">
                        Погоджуюсь
                      </button>
                      <button disabled={busy} onClick={() => respond(i.id, false)} className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-200 px-4 py-1.5 rounded-lg font-bold">
                        Оскаржити
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
