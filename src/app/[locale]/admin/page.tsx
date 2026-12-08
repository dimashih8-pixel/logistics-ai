"use client";
import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { translateStatus } from "../../../lib/orderStatus";
import { tons } from "../../../lib/labels";

type Tab = "stats" | "complaints" | "users" | "cargos" | "orders";

const TABS: [Tab, string][] = [
  ["stats", "Статистика"],
  ["complaints", "Скарги"],
  ["users", "Користувачі"],
  ["cargos", "Вантажі"],
  ["orders", "Замовлення"],
];

const COMPLAINT_TYPE: Record<string, string> = {
  ORDER_ISSUE: "Проблема із замовленням",
  FRAUD: "Підозра на шахрайство",
  REVIEW_DISPUTE: "Оскарження відгуку",
  OTHER: "Інше",
};
const COMPLAINT_STATUS: Record<string, [string, string]> = {
  OPEN: ["Відкрита", "bg-yellow-500/20 text-yellow-400"],
  CONFIRMED: ["Підтверджено", "bg-green-500/20 text-green-400"],
  REJECTED: ["Відхилено", "bg-zinc-700 text-zinc-300"],
};
const ROLE: Record<string, string> = { CUSTOMER: "Замовник", CARRIER: "Перевізник", ADMIN: "Адмін" };

const card = "bg-zinc-900 border border-zinc-800 rounded-2xl";
const btn = "px-3 py-1.5 rounded-lg text-xs font-bold disabled:opacity-50";
const fmtDate = (d: string) => new Date(d).toLocaleString("uk-UA", { dateStyle: "short", timeStyle: "short" });

async function api(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Помилка");
  return data;
}
const patch = (url: string, body: object) =>
  api(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export default function AdminPage() {
  const { data: session, status } = useSession();
  const [tab, setTab] = useState<Tab>("stats");

  if (status === "loading") return <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">Завантаження...</div>;
  if (session?.user?.role !== "ADMIN") {
    return <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">Сторінка лише для адміністратора.</div>;
  }

  return (
    <div className="min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-6xl mx-auto">
        <h1 className="text-4xl font-bold text-white mb-6">Адмінпанель</h1>
        <div className="flex flex-wrap gap-2 mb-6">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-4 py-2 rounded-xl font-bold text-sm ${tab === key ? "bg-purple-600 text-white" : "bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "stats" && <Stats />}
        {tab === "complaints" && <Complaints />}
        {tab === "users" && <Users />}
        {tab === "cargos" && <Cargos />}
        {tab === "orders" && <Orders />}
      </div>
    </div>
  );
}

function Stats() {
  const [s, setS] = useState<any>(null);
  useEffect(() => {
    api("/api/admin/stats").then(setS).catch(() => {});
  }, []);
  if (!s) return <p className="text-zinc-400">Завантаження...</p>;
  const tiles: [string, string | number, string?][] = [
    ["Замовники", s.customers],
    ["Перевізники", s.carriers, `онлайн зараз: ${s.carriersOnline}`],
    ["Заблоковано", s.blocked],
    ["Вантажі на біржі", s.cargosPublished, `за 30 днів створено: ${s.cargosLast30Days}`],
    ["Активні замовлення", s.ordersActive],
    ["Завершені замовлення", s.ordersCompleted],
    ["Оборот завершених", `${s.turnoverCompleted.toLocaleString("uk-UA")} грн`, "перевезення + простій"],
    ["Відкриті скарги", s.complaintsOpen],
  ];
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {tiles.map(([label, value, sub]) => (
        <div key={label} className={`${card} p-5`}>
          <p className={`text-3xl font-bold ${label === "Відкриті скарги" && Number(value) > 0 ? "text-yellow-400" : "text-white"}`}>{value}</p>
          <p className="text-zinc-400 text-sm mt-1">{label}</p>
          {sub && <p className="text-zinc-600 text-xs mt-1">{sub}</p>}
        </div>
      ))}
    </div>
  );
}

function Complaints() {
  const [items, setItems] = useState<any[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const load = useCallback(() => api("/api/admin/complaints").then(setItems).catch(() => setItems([])), []);
  useEffect(() => { load(); }, [load]);

  const resolve = async (id: string, decision: "CONFIRMED" | "REJECTED") => {
    setBusy(id);
    try {
      await patch("/api/admin/complaints", { complaintId: id, decision, adminNote: notes[id] || "" });
      await load();
    } catch (e: any) {
      alert(e.message);
    }
    setBusy("");
  };

  if (!items) return <p className="text-zinc-400">Завантаження...</p>;
  if (items.length === 0) return <p className="text-zinc-400">Скарг немає.</p>;
  return (
    <div className="space-y-4">
      {items.map((c) => (
        <div key={c.id} className={`${card} p-5`}>
          <div className="flex flex-wrap justify-between gap-2 mb-2">
            <p className="text-white font-bold">{COMPLAINT_TYPE[c.type] || c.type}</p>
            <span className={`px-3 py-1 rounded-full text-xs font-bold ${COMPLAINT_STATUS[c.status]?.[1]}`}>{COMPLAINT_STATUS[c.status]?.[0]}</span>
          </div>
          <p className="text-zinc-400 text-sm">
            Від: <Link href={`/uk/users/${c.author.id}`} className="text-white hover:text-blue-400">{c.author.name}</Link> ({ROLE[c.author.role]}) ·
            на: <Link href={`/uk/users/${c.targetUser.id}`} className="text-white hover:text-blue-400">{c.targetUser.name}</Link> ({ROLE[c.targetUser.role]})
            {c.targetUser.isBlocked && <span className="text-red-400"> · заблоковано</span>} · {fmtDate(c.createdAt)}
          </p>
          {c.order && (
            <Link href={`/uk/dashboard/my-orders/${c.order.id}`} className="text-blue-400 text-sm hover:underline">
              Замовлення: {c.order.cargo.fromCity} → {c.order.cargo.toCity} ({translateStatus(c.order.status)}) →
            </Link>
          )}
          {c.review && (
            <p className="text-zinc-300 text-sm mt-2 bg-zinc-800/60 rounded-lg p-2">
              Відгук: {"★".repeat(c.review.rating)} {c.review.text || "(без тексту)"} {c.review.removed && <span className="text-red-400">— прибрано</span>}
            </p>
          )}
          <p className="text-zinc-200 mt-3 whitespace-pre-wrap">{c.text}</p>
          {c.status === "OPEN" ? (
            <div className="mt-4 space-y-2">
              <input
                value={notes[c.id] || ""}
                onChange={(e) => setNotes({ ...notes, [c.id]: e.target.value })}
                placeholder="Пояснення рішення (побачить автор скарги)"
                className="w-full p-2 bg-zinc-800 text-white rounded-lg border border-zinc-700 text-sm"
              />
              <div className="flex gap-2">
                <button disabled={busy === c.id} onClick={() => resolve(c.id, "CONFIRMED")} className={`${btn} bg-green-600 text-white`}>
                  Підтвердити{c.type === "REVIEW_DISPUTE" ? " (прибрати відгук)" : ""}
                </button>
                <button disabled={busy === c.id} onClick={() => resolve(c.id, "REJECTED")} className={`${btn} bg-zinc-700 text-white`}>
                  Відхилити
                </button>
              </div>
              <p className="text-zinc-600 text-xs">Підтверджені скарги видно в показниках надійності користувача. Блокування — у вкладці «Користувачі».</p>
            </div>
          ) : (
            c.adminNote && <p className="text-zinc-400 text-sm mt-2">Рішення: {c.adminNote}</p>
          )}
        </div>
      ))}
    </div>
  );
}

const KIND: Record<string, string> = { FOP: "ФОП", COMPANY: "Компанія", PERSON: "Фізособа" };

// Заявки на перевірку: звірити код у реєстрі, за потреби зателефонувати, і схвалити/відхилити
function VerificationRequests({ onChange }: { onChange: () => void }) {
  const [items, setItems] = useState<any[] | null>(null);
  const load = useCallback(() => api("/api/admin/verification").then(setItems).catch(() => setItems([])), []);
  useEffect(() => {
    load();
  }, [load]);

  const decide = async (id: string, action: "approve" | "reject") => {
    const note = window.prompt(
      action === "approve"
        ? "Що перевірено? (напр. «ІПН збігається з реєстром ФОП, телефон підтверджено дзвінком»)"
        : "Причина відмови (її побачить користувач)"
    );
    if (note === null) return;
    try {
      await patch("/api/admin/verification", { id, action, note });
      await load();
      onChange();
    } catch (e: any) {
      alert(e.message);
    }
  };

  if (!items || items.length === 0) return null;
  return (
    <div className={`${card} p-4 border-emerald-500/40`}>
      <p className="text-white font-bold mb-3">🛡 Заявки на перевірку: {items.length}</p>
      <div className="space-y-3">
        {items.map((r) => (
          <div key={r.id} className="p-3 rounded-xl bg-zinc-800/60 text-sm">
            <p className="text-white font-bold">
              {r.user?.name} · {r.user?.role === "CARRIER" ? "перевізник" : "замовник"}
              <span className="text-zinc-400 font-normal"> · {r.user?.email}{r.user?.phone ? ` · ${r.user.phone}` : ""}</span>
            </p>
            <p className="text-zinc-300 mt-1">
              {KIND[r.kind] || r.kind}: <b>{r.legalName}</b> · код <b className="font-mono">{r.code}</b>
            </p>
            {r.comment && <p className="text-zinc-400 mt-1">💬 {r.comment}</p>}
            <div className="flex flex-wrap gap-2 mt-2">
              <a href={`https://www.google.com/search?q=${encodeURIComponent((r.kind === "COMPANY" ? "ЄДРПОУ " : "ФОП ") + r.code)}`} target="_blank" rel="noreferrer" className={`${btn} bg-zinc-700 text-white`}>
                🔎 Знайти в реєстрах
              </a>
              <button onClick={() => decide(r.id, "approve")} className={`${btn} bg-green-600 text-white`}>✅ Схвалити</button>
              <button onClick={() => decide(r.id, "reject")} className={`${btn} bg-red-600/80 text-white`}>Відхилити</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Users() {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<any[] | null>(null);
  const load = useCallback(
    () => api(`/api/admin/users${q ? `?q=${encodeURIComponent(q)}` : ""}`).then(setItems).catch(() => setItems([])),
    [q]
  );
  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [load]);

  const act = async (userId: string, action: string, ask?: string) => {
    let note: string | undefined;
    if (ask) {
      const v = window.prompt(ask);
      if (v === null) return;
      note = v;
    } else if (!confirm("Підтвердити дію?")) return;
    try {
      await patch("/api/admin/users", { userId, action, note });
      await load();
    } catch (e: any) {
      alert(e.message);
    }
  };

  return (
    <div className="space-y-4">
      <VerificationRequests onChange={load} />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Пошук за ім'ям, email або телефоном"
        className="w-full p-3 bg-zinc-900 text-white rounded-xl border border-zinc-800 outline-none"
      />
      {!items ? (
        <p className="text-zinc-400">Завантаження...</p>
      ) : (
        <div className={`${card} overflow-x-auto`}>
          <table className="w-full text-sm text-left">
            <thead className="text-zinc-400 border-b border-zinc-800">
              <tr>
                <th className="p-3">Користувач</th>
                <th className="p-3">Роль</th>
                <th className="p-3">Рейтинг</th>
                <th className="p-3">Активність</th>
                <th className="p-3">Скарг на нього</th>
                <th className="p-3">Статус</th>
                <th className="p-3"></th>
              </tr>
            </thead>
            <tbody>
              {items.map((u) => (
                <tr key={u.id} className="border-b border-zinc-800 last:border-0 align-top">
                  <td className="p-3">
                    <Link href={`/uk/users/${u.id}`} className="text-white font-bold hover:text-blue-400">{u.name}</Link>
                    <p className="text-zinc-500 text-xs">{u.email}{u.phone ? ` · ${u.phone}` : ""}</p>
                    <p className="text-zinc-600 text-xs">з {new Date(u.createdAt).toLocaleDateString("uk-UA")}</p>
                  </td>
                  <td className="p-3 text-zinc-300">{ROLE[u.role]}{u.isOnline ? " · онлайн" : ""}</td>
                  <td className="p-3 text-zinc-300">{u.ratingCount ? `★ ${u.rating.toFixed(1)} (${u.ratingCount})` : "—"}</td>
                  <td className="p-3 text-zinc-400 text-xs">
                    {u.role === "CARRIER" ? `машин: ${u._count.vehicles}, рейсів: ${u._count.ordersAsCarrier}` : `вантажів: ${u._count.cargos}`}
                  </td>
                  <td className={`p-3 ${u._count.complaintsAgainst ? "text-yellow-400 font-bold" : "text-zinc-400"}`}>{u._count.complaintsAgainst}</td>
                  <td className="p-3 text-xs space-y-1">
                    {u.isBlocked ? <p className="text-red-400 font-bold">Заблоковано: {u.blockedReason}</p> : <p className="text-zinc-400">Активний</p>}
                    {u.isVerified ? <p className="text-green-400" title={u.verifiedNote || ""}>Перевірено ✓</p> : <p className="text-zinc-500">Не перевірено</p>}
                  </td>
                  <td className="p-3">
                    {u.role !== "ADMIN" && (
                      <div className="flex flex-col gap-1 items-end">
                        {u.isVerified ? (
                          <button onClick={() => act(u.id, "unverify")} className={`${btn} bg-zinc-700 text-white`}>Зняти «Перевірено»</button>
                        ) : (
                          <button
                            onClick={() => act(u.id, "verify", "Що саме перевірено? (напр. «паспорт і техпаспорт АА1234ВВ, телефон підтверджено дзвінком»)")}
                            className={`${btn} bg-green-600 text-white`}
                          >
                            Позначити «Перевірено»
                          </button>
                        )}
                        {u.isBlocked ? (
                          <button onClick={() => act(u.id, "unblock")} className={`${btn} bg-zinc-700 text-white`}>Розблокувати</button>
                        ) : (
                          <button onClick={() => act(u.id, "block", "Причина блокування (після перевірки):")} className={`${btn} bg-red-600 text-white`}>
                            Заблокувати
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-zinc-600 text-xs">
        «Перевірено» ставиться лише після реальної перевірки документів (поки — вручну, наприклад фото в чаті або зустріч). Заблокований не може увійти,
        його вантажі знімаються з біржі, пропозиції відхиляються. Усі дії записуються в журнал.
      </p>
    </div>
  );
}

function Cargos() {
  const [items, setItems] = useState<any[] | null>(null);
  const load = useCallback(() => api("/api/admin/cargos").then(setItems).catch(() => setItems([])), []);
  useEffect(() => { load(); }, [load]);

  const cancel = async (id: string) => {
    const note = window.prompt("Причина зняття вантажу з біржі:");
    if (note === null) return;
    try {
      await patch("/api/admin/cargos", { cargoId: id, note });
      await load();
    } catch (e: any) {
      alert(e.message);
    }
  };

  if (!items) return <p className="text-zinc-400">Завантаження...</p>;
  return (
    <div className={`${card} overflow-x-auto`}>
      <table className="w-full text-sm text-left">
        <thead className="text-zinc-400 border-b border-zinc-800">
          <tr>
            <th className="p-3">Маршрут</th>
            <th className="p-3">Вантаж</th>
            <th className="p-3">Замовник</th>
            <th className="p-3">Ціна</th>
            <th className="p-3">Статус</th>
            <th className="p-3">Пропозицій / сповіщено</th>
            <th className="p-3"></th>
          </tr>
        </thead>
        <tbody>
          {items.map((c) => (
            <tr key={c.id} className="border-b border-zinc-800 last:border-0">
              <td className="p-3 text-white font-bold">{c.fromCity} → {c.toCity}<p className="text-zinc-600 text-xs font-normal">{fmtDate(c.createdAt)}</p></td>
              <td className="p-3 text-zinc-300">{c.title}, {tons(c.weightKg)}</td>
              <td className="p-3">
                <Link href={`/uk/users/${c.customer.id}`} className="text-zinc-300 hover:text-blue-400">{c.customer.name}</Link>
                {c.customer.isBlocked && <span className="text-red-400 text-xs"> (заблок.)</span>}
              </td>
              <td className="p-3 text-zinc-300">{c.priceOffered ?? "—"} грн</td>
              <td className="p-3 text-zinc-300">{translateStatus(c.status)}</td>
              <td className="p-3 text-zinc-400">{c._count.offers} / {c._count.notifications}</td>
              <td className="p-3">
                {c.status === "PUBLISHED" && (
                  <button onClick={() => cancel(c.id)} className={`${btn} bg-red-600/20 text-red-400`}>Зняти з біржі</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Orders() {
  const [items, setItems] = useState<any[] | null>(null);
  useEffect(() => {
    api("/api/admin/orders").then(setItems).catch(() => setItems([]));
  }, []);
  if (!items) return <p className="text-zinc-400">Завантаження...</p>;
  return (
    <div className={`${card} overflow-x-auto`}>
      <table className="w-full text-sm text-left">
        <thead className="text-zinc-400 border-b border-zinc-800">
          <tr>
            <th className="p-3">Замовлення</th>
            <th className="p-3">Замовник → Перевізник</th>
            <th className="p-3">Сума</th>
            <th className="p-3">Статус</th>
            <th className="p-3">Скарги</th>
          </tr>
        </thead>
        <tbody>
          {items.map((o) => (
            <tr key={o.id} className="border-b border-zinc-800 last:border-0">
              <td className="p-3">
                <Link href={`/uk/dashboard/my-orders/${o.id}`} className="text-white font-bold hover:text-blue-400">
                  #{o.id.slice(-6)} {o.cargo.fromCity} → {o.cargo.toCity}
                </Link>
                <p className="text-zinc-600 text-xs">{fmtDate(o.createdAt)}</p>
              </td>
              <td className="p-3 text-zinc-300">{o.customer.name} → {o.carrier.name}</td>
              <td className="p-3 text-zinc-300">
                {o.finalPrice + (o.waitCharge || 0)} грн{o.waitCharge ? <span className="text-zinc-500 text-xs"> (у т.ч. простій {o.waitCharge})</span> : null}
              </td>
              <td className="p-3 text-zinc-300">{translateStatus(o.status)}</td>
              <td className={`p-3 ${o._count.complaints ? "text-yellow-400 font-bold" : "text-zinc-500"}`}>{o._count.complaints}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
