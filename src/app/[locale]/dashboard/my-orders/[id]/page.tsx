"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { translateStatus, ORDER_STAGES, nextActions, isConfirmedStage } from "../../../../../lib/orderStatus";
import { OrderReviews, ComplaintButton } from "../../../../../components/OrderReputation";
import { DowntimeBlock } from "../../../../../components/DowntimeBlock";
import { IncidentBlock } from "../../../../../components/IncidentBlock";
import { tons } from "../../../../../lib/labels";
import { RiskBadge } from "../../../../../components/RiskBadge";
import { RouteMap } from "../../../../../components/RouteMap";
import { OrderDocuments } from "../../../../../components/OrderDocuments";

const STAGE_SHORT: Record<string, string> = {
  PUBLISHED: "Опубліковано",
  CARRIER_SELECTED: "Обрано",
  CONFIRMED: "Підтверджено",
  ARRIVED_LOADING: "На завантаженні",
  LOADED: "Завантажено",
  IN_TRANSIT: "Відправився",
  ARRIVED_UNLOADING: "Прибув",
  DELIVERED: "Отримано",
  COMPLETED: "Завершено",
};

const minutesSince = (iso: string) => (Date.now() - new Date(iso).getTime()) / 60000;
const timeAgo = (iso: string) => {
  const m = Math.round(minutesSince(iso));
  if (m < 1) return "щойно";
  if (m < 60) return `${m} хв тому`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} год тому`;
  return new Date(iso).toLocaleString("uk-UA");
};

export default function OrderDetailsPage() {
  const { id } = useParams();
  const router = useRouter();
  const { data: session } = useSession();
  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadOrder = useCallback(async () => {
    const res = await fetch(`/api/orders/${id}`);
    if (!res.ok) {
      setOrder(null);
      return;
    }
    setOrder(await res.json());
  }, [id]);

  useEffect(() => {
    if (id) loadOrder().finally(() => setLoading(false));
  }, [id, loadOrder]);

  // Поки замовлення в роботі — оновлюємо раз на хвилину (етапи і місцезнаходження машини)
  useEffect(() => {
    if (!id) return;
    const t = setInterval(() => loadOrder(), 60_000);
    return () => clearInterval(t);
  }, [id, loadOrder]);

  const showError = async (res: Response, fallback: string) => {
    const data = await res.json().catch(() => ({}));
    alert(data.error || fallback);
  };

  const updateStatus = async (newStatus: string, label: string) => {
    if (!confirm(`Підтвердити: «${label}»?`)) return;
    setBusy(true);
    const res = await fetch(`/api/orders/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus }),
    });
    if (res.ok) await loadOrder();
    else await showError(res, "Помилка оновлення статусу");
    setBusy(false);
  };

  const respond = async (accept: boolean, question: string) => {
    if (!confirm(question)) return;
    setBusy(true);
    const res = await fetch(`/api/orders/${id}/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accept }),
    });
    if (res.ok) {
      if (accept) await loadOrder();
      else router.push("/uk/dashboard/my-orders");
    } else {
      await showError(res, "Помилка");
    }
    setBusy(false);
  };

  if (loading) return <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">Завантаження...</div>;
  if (!order) return <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">Замовлення не знайдено</div>;

  const isCustomer = session?.user?.id === order.customerId;
  const isCarrier = session?.user?.id === order.carrierId;
  const side = isCarrier ? "carrier" : "customer";
  const actions = isCustomer || isCarrier ? nextActions(order.status, side) : [];
  const currentIndex = ORDER_STAGES.indexOf(order.status);
  const waitingCarrier = order.status === "CARRIER_SELECTED";
  const c = order.cargo;

  return (
    <div className="min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2 mb-6">
          <h1 className="text-3xl font-bold text-white">Замовлення #{order.id.slice(-6)}</h1>
          <Link href="/uk/dashboard/my-orders" className="text-zinc-400 hover:text-white">← Назад до замовлень</Link>
        </div>

        {/* Шкала етапів */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 mb-6 overflow-x-auto">
          <ol className="flex min-w-max gap-1">
            {ORDER_STAGES.map((stage, i) => {
              const done = currentIndex >= 0 && i < currentIndex;
              const current = i === currentIndex;
              return (
                <li key={stage} className="flex items-center gap-1">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap ${
                      current ? "bg-blue-600 text-white" : done ? "bg-green-600/20 text-green-400" : "bg-zinc-800 text-zinc-500"
                    }`}
                  >
                    {done ? "✓ " : ""}{STAGE_SHORT[stage]}
                  </span>
                  {i < ORDER_STAGES.length - 1 && <span className="text-zinc-600">›</span>}
                </li>
              );
            })}
          </ol>
          {order.status === "CANCELLED" && <p className="text-red-400 font-bold mt-3">Замовлення скасовано</p>}
        </div>

        {/* Дії */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 mb-6">
          <h2 className="text-xl font-bold text-blue-400 mb-3">Статус: {translateStatus(order.status)}</h2>

          {waitingCarrier && isCarrier && (
            <div className="space-y-3">
              <p className="text-zinc-300">
                Замовник обрав вас для перевезення за <span className="font-bold text-white">{order.finalPrice} грн</span>.
                Після підтвердження відкриються контакти і чат, а машина стане зайнятою.
              </p>
              <div className="flex flex-wrap gap-2">
                <button disabled={busy} onClick={() => respond(true, "Підтвердити замовлення?")} className="bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white px-5 py-2 rounded-xl font-bold">
                  Підтвердити замовлення
                </button>
                <button disabled={busy} onClick={() => respond(false, "Відмовитися від замовлення? Вантаж повернеться на біржу.")} className="bg-red-600/20 hover:bg-red-600/40 disabled:opacity-50 text-red-400 px-5 py-2 rounded-xl font-bold">
                  Відмовитися
                </button>
              </div>
            </div>
          )}

          {waitingCarrier && isCustomer && (
            <div className="space-y-3">
              <p className="text-zinc-300">
                Очікуємо, поки перевізник підтвердить замовлення. Замовлення ще не підтверджене — контакти і чат відкриються після його відповіді.
              </p>
              <button disabled={busy} onClick={() => respond(false, "Скасувати вибір цього перевізника? Вантаж повернеться на біржу, інші пропозиції залишаться.")} className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-200 px-5 py-2 rounded-xl font-bold">
                Скасувати вибір
              </button>
            </div>
          )}

          {actions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {actions.map((a) => (
                <button key={a.to} disabled={busy} onClick={() => updateStatus(a.to, a.label)} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-5 py-2 rounded-xl font-bold">
                  {a.label}
                </button>
              ))}
            </div>
          )}

          {!waitingCarrier && actions.length === 0 && order.status !== "COMPLETED" && order.status !== "CANCELLED" && (
            <p className="text-zinc-400 text-sm">Наступний крок — за іншою стороною замовлення.</p>
          )}
          {order.status === "COMPLETED" && <p className="text-green-400 font-bold">✅ Замовлення успішно завершено!</p>}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
          {/* Вантаж */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-2">
            <h2 className="text-xl font-bold text-blue-400 mb-2">Вантаж</h2>
            <p className="text-white"><span className="text-zinc-400">Маршрут:</span> {c.fromCity} → {c.toCity} <RiskBadge on={c.riskZone} /></p>
            {c.fromAddress && <p className="text-white"><span className="text-zinc-400">Завантаження:</span> {c.fromAddress}</p>}
            {c.toAddress && <p className="text-white"><span className="text-zinc-400">Розвантаження:</span> {c.toAddress}</p>}
            <p className="text-white"><span className="text-zinc-400">Опис:</span> {c.title}</p>
            <p className="text-white"><span className="text-zinc-400">Вага:</span> {tons(c.weightKg)}{c.pallets ? ` · ${c.pallets} палет` : ""}</p>
            {(c.tempMin != null || c.tempMax != null) && (
              <p className="text-white"><span className="text-zinc-400">Температура:</span> {c.tempMin ?? "…"} … {c.tempMax ?? "…"} °C</p>
            )}
            {c.requirements && <p className="text-white"><span className="text-zinc-400">Вимоги:</span> {c.requirements}</p>}
            <p className="text-white"><span className="text-zinc-400">Дата завантаження:</span> {new Date(c.loadingDate).toLocaleDateString("uk-UA")}</p>
            <p className="text-white">
              <span className="text-zinc-400">Ціна:</span> <span className="font-bold text-green-400">{order.finalPrice} грн</span>
              {order.waitCharge > 0 && <span className="text-zinc-400"> + простій {order.waitCharge} грн = <span className="text-green-400 font-bold">{order.finalPrice + order.waitCharge} грн</span></span>}
            </p>
            {c.mode === "DOCUMENTS" && (
              <p className="text-yellow-400 text-sm">Оформлення з документами — договір, ТТН, рахунок і акт додавайте в блоці «📄 Документи» нижче.</p>
            )}
          </div>

          {/* Учасники */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
            <h2 className="text-xl font-bold text-blue-400">Учасники</h2>
            <div>
              <p className="text-zinc-400 text-sm">Замовник</p>
              <Link href={`/uk/users/${order.customerId}`} className="text-white font-bold hover:text-blue-400">{order.customer.name}</Link>
              <p className="text-blue-400">{order.contactsOpen ? (c.contactPhone || order.customer.phone || "Телефон не вказано") : "🔒 Після підтвердження"}</p>
            </div>
            <div>
              <p className="text-zinc-400 text-sm">Перевізник</p>
              <Link href={`/uk/users/${order.carrierId}`} className="text-white font-bold hover:text-blue-400">{order.carrier.name}</Link>
              <p className="text-blue-400">{order.contactsOpen ? (order.carrier.phone || "Телефон не вказано") : "🔒 Після підтвердження"}</p>
            </div>
            {order.vehicle && (
              <div>
                <p className="text-zinc-400 text-sm">Машина</p>
                <p className="text-white">{order.vehicle.plateNumber || "Без номеру"} · {tons(order.vehicle.capacityKg)}</p>
              </div>
            )}
          </div>
        </div>

        {/* Зрив перевезення / воєнні обставини */}
        {session?.user?.id && (isConfirmedStage(order.status) || order.status === "CANCELLED") && (
          <IncidentBlock order={order} myId={session.user.id} onChanged={loadOrder} />
        )}

        {/* Простій на завантаженні / розвантаженні */}
        {isConfirmedStage(order.status) && <DowntimeBlock order={order} isCarrier={isCarrier} onChanged={loadOrder} />}

        {/* Документи замовлення */}
        {session?.user?.id && <OrderDocuments order={order} myId={session.user.id} />}

        {/* Відгуки — після завершення */}
        {session?.user?.id && <OrderReviews order={order} myId={session.user.id} onChanged={loadOrder} />}

        {/* Карта маршруту; поки рейс триває і GPS увімкнено — з машиною */}
        <RouteMap
          cargoId={order.cargoId}
          className="mb-6"
          truck={order.tracking?.on && order.tracking.lat != null ? { lat: order.tracking.lat, lng: order.tracking.lng, label: "Машина зараз тут" } : null}
        />

        {/* Де машина (GPS) */}
        {order.tracking && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 mb-6">
            <h2 className="text-xl font-bold text-blue-400 mb-3">📍 Де машина</h2>
            {order.tracking.on ? (
              <div className="space-y-2 text-zinc-300">
                <p>
                  {order.tracking.city ? <span className="text-white font-bold">{order.tracking.city}</span> : "Координати отримано"}
                  {" · "}оновлено {timeAgo(order.tracking.at)}
                  {order.tracking.accuracyM != null ? ` · точність ±${Math.round(order.tracking.accuracyM)} м` : ""}
                </p>
                {minutesSince(order.tracking.at) > 15 && (
                  <p className="text-yellow-400 text-sm">Давно не оновлювалось — у водія, ймовірно, закритий сайт або немає зв'язку.</p>
                )}
                {order.tracking.otherVehicle && (
                  <p className="text-yellow-400 text-sm">Водій зараз позначив іншу машину — координати можуть не відповідати цьому замовленню.</p>
                )}
                <a
                  href={`https://www.openstreetmap.org/?mlat=${order.tracking.lat}&mlon=${order.tracking.lng}#map=13/${order.tracking.lat}/${order.tracking.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block text-blue-400 hover:underline"
                >
                  Відкрити на карті →
                </a>
              </div>
            ) : (
              <p className="text-zinc-400">
                GPS водія вимкнено{order.tracking.city ? ` (останнє вказане місто: ${order.tracking.city})` : ""}. Стан перевезення видно з етапів, які перевізник відмічає вручну.
              </p>
            )}
          </div>
        )}

        {/* Чат */}
        <OrderChat orderId={String(id)} enabled={isConfirmedStage(order.status)} closed={order.status === "COMPLETED"} />

        {/* Історія змін */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 mt-6">
          <h2 className="text-xl font-bold text-blue-400 mb-4">Історія змін</h2>
          {order.events?.length ? (
            <ol className="space-y-2">
              {order.events.map((e: any) => (
                <li key={e.id} className="flex flex-col sm:flex-row sm:gap-4 text-sm">
                  <span className="text-zinc-500 whitespace-nowrap">{new Date(e.createdAt).toLocaleString("uk-UA")}</span>
                  <span className="text-white font-bold">{translateStatus(e.status)}</span>
                  <span className="text-zinc-400">
                    {e.actorId === order.customerId ? "замовник" : e.actorId === order.carrierId ? "перевізник" : ""}
                    {e.note ? ` — ${e.note}` : ""}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-zinc-500 text-sm">Історія ведеться для замовлень, створених після оновлення.</p>
          )}
        </div>

        {(isCustomer || isCarrier) && isConfirmedStage(order.status) && <ComplaintButton orderId={order.id} />}
      </div>
    </div>
  );
}

function OrderChat({ orderId, enabled, closed }: { orderId: string; enabled: boolean; closed: boolean }) {
  const [messages, setMessages] = useState<any[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const lastRef = useRef<string | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let stop = false;
    const poll = async () => {
      const after = lastRef.current ? `?after=${encodeURIComponent(lastRef.current)}` : "";
      const res = await fetch(`/api/orders/${orderId}/messages${after}`).catch(() => null);
      if (!res || !res.ok || stop) return;
      const data = await res.json();
      if (Array.isArray(data) && data.length) {
        lastRef.current = data[data.length - 1].createdAt;
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          return [...prev, ...data.filter((m: any) => !seen.has(m.id))];
        });
      }
    };
    poll();
    const t = setInterval(poll, 5000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [orderId, enabled]);

  useEffect(() => {
    boxRef.current?.scrollTo({ top: boxRef.current.scrollHeight });
  }, [messages.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    setError("");
    const res = await fetch(`/api/orders/${orderId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setText("");
      lastRef.current = data.createdAt;
      setMessages((prev) => [...prev, data]);
    } else {
      // Не показуємо повідомлення як надіслане, якщо сервер його не прийняв
      setError(data.error || "Не вдалося надіслати");
    }
    setSending(false);
  };

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
      <h2 className="text-xl font-bold text-blue-400 mb-4">Чат</h2>
      {!enabled ? (
        <p className="text-zinc-500 text-sm">🔒 Чат відкриється після підтвердження замовлення перевізником.</p>
      ) : (
        <>
          <p className="mb-3 text-xs text-yellow-200/90 bg-yellow-500/10 border border-yellow-500/30 rounded-xl px-3 py-2">
            ⚠️ Будьте обережні: не робіть передоплат «за пропуск», «за бронь» чи «за документи» і не надсилайте дані карток. Біржа ніколи не просить грошей у чаті.
          </p>
          <div ref={boxRef} className="h-72 overflow-y-auto space-y-2 mb-4 pr-1">
            {messages.length === 0 && <p className="text-zinc-500 text-sm">Повідомлень ще немає.</p>}
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[80%] rounded-2xl px-4 py-2 ${m.mine ? "bg-blue-600 text-white" : "bg-zinc-800 text-zinc-100"}`}>
                  {!m.mine && <p className="text-xs text-zinc-400 mb-1">{m.sender?.name}</p>}
                  <p className="whitespace-pre-wrap break-words">{m.text}</p>
                  <p className="text-[10px] opacity-60 mt-1 text-right">{new Date(m.createdAt).toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit" })}</p>
                </div>
              </div>
            ))}
          </div>
          {closed ? (
            <p className="text-zinc-500 text-sm">Замовлення завершено — чат доступний лише для читання.</p>
          ) : (
            <form onSubmit={send} className="flex gap-2">
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={2000}
                placeholder="Напишіть повідомлення…"
                className="flex-1 p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none"
              />
              <button disabled={sending || !text.trim()} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold px-5 rounded-xl">
                Надіслати
              </button>
            </form>
          )}
          {error && <p className="text-red-400 text-sm mt-2">{error}</p>}
          <p className="text-zinc-600 text-xs mt-2">Поки що лише текст. Фото і документи — на етапі «Документи».</p>
        </>
      )}
    </div>
  );
}
