"use client";
import { useEffect, useState } from "react";
import { calcWait, formatMinutes, FREE_MINUTES } from "../lib/downtime";

/**
 * Таймер простою на завантаженні і розвантаженні + підсумкова сума замовлення.
 * Таймер іде в браузері щосекунди; на сервері час фіксується за відмітками етапів.
 */
export function DowntimeBlock({
  order,
  isCarrier,
  onChanged,
}: {
  order: any;
  isCarrier: boolean;
  onChanged: () => void;
}) {
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);

  const running =
    (order.loadingArrivedAt && !order.loadingDoneAt) || (order.unloadingArrivedAt && !order.unloadingDoneAt);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);

  if (!order.loadingArrivedAt && !order.unloadingArrivedAt && !order.waitRatePerHour) return null;

  const rate: number | null = order.waitRatePerHour ?? null;
  const loading = calcWait({ startedAt: order.loadingArrivedAt, endedAt: order.loadingDoneAt }, rate, now);
  const unloading = calcWait({ startedAt: order.unloadingArrivedAt, endedAt: order.unloadingDoneAt }, rate, now);
  const waitTotal = loading.charge + unloading.charge;
  const total = order.finalPrice + waitTotal;

  const markUnloaded = async () => {
    if (!confirm("Відмітити, що розвантаження закінчено? Таймер простою зупиниться.")) return;
    setBusy(true);
    const res = await fetch(`/api/orders/${order.id}/unloaded`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) onChanged();
    else alert(data.error || "Помилка");
  };

  const Segment = ({
    title,
    calc,
    arrivedAt,
    doneAt,
    arrivalKm,
  }: {
    title: string;
    calc: ReturnType<typeof calcWait>;
    arrivedAt: string | null;
    doneAt: string | null;
    arrivalKm: number | null;
  }) => {
    if (!calc.started) return <p className="text-zinc-500 text-sm">{title}: таймер запуститься, коли водій відмітить прибуття.</p>;
    const seconds = Math.floor((now - new Date(arrivedAt!).getTime()) / 1000) % 60;
    return (
      <div className="bg-zinc-800/50 rounded-xl p-4">
        <div className="flex flex-wrap justify-between gap-2">
          <p className="text-white font-bold">{title}</p>
          <p className={`font-mono text-lg ${calc.running ? "text-yellow-300" : "text-zinc-300"}`}>
            {formatMinutes(calc.minutes)}
            {calc.running ? ` ${String(seconds).padStart(2, "0")} с` : ""}
          </p>
        </div>
        <p className="text-zinc-400 text-sm mt-1">
          Прибув: {new Date(arrivedAt!).toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit" })}
          {doneAt ? ` · закінчено: ${new Date(doneAt).toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit" })}` : " · триває"}
        </p>
        <p className="text-sm mt-1">
          {calc.freeLeftMinutes > 0 && calc.running ? (
            <span className="text-green-400">Безкоштовно ще {formatMinutes(calc.freeLeftMinutes)}</span>
          ) : calc.paidHours > 0 ? (
            <span className="text-yellow-400">
              Платних годин: {calc.paidHours}
              {rate ? ` × ${rate} грн = ${calc.charge} грн` : " (ставку не погоджено — не оплачується)"}
            </span>
          ) : (
            <span className="text-green-400">У межах безкоштовної години</span>
          )}
        </p>
        {arrivalKm != null ? (
          <p className={`text-xs mt-1 ${arrivalKm > 2 ? "text-red-400" : "text-zinc-500"}`}>
            {arrivalKm > 2
              ? `⚠️ За GPS водій відмітив прибуття за ${arrivalKm} км від адреси`
              : `✓ Прибуття підтверджено GPS (${arrivalKm} км від адреси)`}
          </p>
        ) : (
          <p className="text-xs mt-1 text-zinc-500">Прибуття відмічено вручну (GPS-підтвердження немає)</p>
        )}
      </div>
    );
  };

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 mb-6 space-y-4">
      <div className="flex flex-wrap justify-between gap-2">
        <h2 className="text-xl font-bold text-blue-400">⏱ Простій</h2>
        <p className="text-zinc-400 text-sm">
          {rate != null
            ? `Перша година безкоштовна, далі ${rate} грн за кожну розпочату годину`
            : "Ставку простою не погоджено — простій не оплачується"}
        </p>
      </div>

      <Segment
        title="На завантаженні"
        calc={loading}
        arrivedAt={order.loadingArrivedAt}
        doneAt={order.loadingDoneAt}
        arrivalKm={order.loadingArrivalKm}
      />
      <Segment
        title="На розвантаженні"
        calc={unloading}
        arrivedAt={order.unloadingArrivedAt}
        doneAt={order.unloadingDoneAt}
        arrivalKm={order.unloadingArrivalKm}
      />

      {isCarrier && order.status === "ARRIVED_UNLOADING" && order.unloadingArrivedAt && !order.unloadingDoneAt && (
        <button disabled={busy} onClick={markUnloaded} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-5 py-2 rounded-xl font-bold">
          Розвантажено (зупинити таймер)
        </button>
      )}

      <div className="border-t border-zinc-800 pt-4 space-y-1">
        <p className="text-zinc-300">Перевезення: <span className="text-white font-bold">{order.finalPrice} грн</span></p>
        <p className="text-zinc-300">
          Простій: <span className="text-white font-bold">{waitTotal} грн</span>
          {running ? <span className="text-zinc-500 text-sm"> (таймер іде — сума ще може зрости)</span> : null}
        </p>
        <p className="text-lg text-zinc-300">Разом: <span className="text-green-400 font-bold">{total} грн</span></p>
      </div>
      <p className="text-zinc-600 text-xs">
        Перша година ({FREE_MINUTES} хв) — безкоштовна. Таймер завантаження зупиняє будь-яка сторона кнопкою «Завантажено».
        Незгодні з простоєм — поскаржтеся внизу сторінки.
      </p>
    </div>
  );
}
