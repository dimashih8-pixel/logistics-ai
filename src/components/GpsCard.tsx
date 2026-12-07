"use client";
import { useEffect, useState } from "react";
import type { GpsState } from "./GpsTracker";
import { tons } from "../lib/labels";

/**
 * Карточка "Геолокація" в кабінеті перевізника: пояснення, згода, вибір машини, статус.
 * Системний запит браузера з'являється лише після натискання кнопки (після нашого пояснення).
 */
export function GpsCard({ isOnline }: { isOnline: boolean }) {
  const [settings, setSettings] = useState<any>(null);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [state, setState] = useState<GpsState>({ kind: "off" });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  const load = async () => {
    const [s, v] = await Promise.all([
      fetch("/api/location").then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/api/vehicles").then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ]);
    setSettings(s);
    setVehicles(Array.isArray(v) ? v : []);
  };

  useEffect(() => {
    load();
    const prev = (window as any).__gpsState;
    if (prev) setState(prev);
    const onStatus = (e: Event) => setState((e as CustomEvent).detail);
    window.addEventListener("gps-status", onStatus);
    return () => window.removeEventListener("gps-status", onStatus);
  }, []);

  const notifyTracker = () => window.dispatchEvent(new Event("gps-settings-changed"));

  const patch = async (body: object) => {
    const res = await fetch("/api/location", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Помилка");
  };

  const enable = () => {
    setNote("");
    if (!("geolocation" in navigator)) {
      setState({ kind: "unsupported" });
      return;
    }
    setBusy(true);
    // Запит дозволу браузера — тільки за натисканням кнопки
    navigator.geolocation.getCurrentPosition(
      async () => {
        try {
          // Якщо машина ще не обрана, а вона одна — обираємо її
          const only = !settings?.activeVehicleId && vehicles.length === 1 ? vehicles[0].id : undefined;
          await patch({ gpsEnabled: true, ...(only ? { activeVehicleId: only } : {}) });
          await load();
          notifyTracker();
        } catch (e: any) {
          setNote(e.message);
        }
        setBusy(false);
      },
      (err) => {
        setBusy(false);
        setState(err.code === err.PERMISSION_DENIED ? { kind: "denied" } : { kind: "error", message: err.message });
      },
      { enableHighAccuracy: false, timeout: 20_000 }
    );
  };

  const disable = async () => {
    setBusy(true);
    try {
      await patch({ gpsEnabled: false });
      await load();
      notifyTracker();
    } catch (e: any) {
      setNote(e.message);
    }
    setBusy(false);
  };

  const chooseVehicle = async (id: string) => {
    try {
      await patch({ activeVehicleId: id || null });
      await load();
      notifyTracker();
    } catch (e: any) {
      setNote(e.message);
    }
  };

  if (!settings) return null;
  const enabled = settings.gpsEnabled;

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 mb-8">
      <h2 className="text-xl font-bold text-white mb-2">📍 Геолокація</h2>

      {!enabled ? (
        <>
          <p className="text-zinc-300 mb-4">
            Дозволити визначати ваше місцезнаходження? AI-диспетчер підбиратиме вантажі поруч із вами, а замовник під час
            перевезення бачитиме, де машина. Координати передаються лише коли ви онлайн і сайт відкритий, і лише вашим
            замовникам в активних замовленнях. Вимкнути можна будь-коли.
          </p>
          <button disabled={busy} onClick={enable} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold px-5 py-2 rounded-xl">
            {busy ? "Очікуємо дозволу браузера..." : "Дозволити геолокацію"}
          </button>
        </>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <label className="text-zinc-400 text-sm">Я зараз у машині:</label>
            <select
              value={settings.activeVehicleId ?? ""}
              onChange={(e) => chooseVehicle(e.target.value)}
              className="p-2 bg-zinc-800 text-white rounded-lg border border-zinc-700 outline-none"
            >
              <option value="">— оберіть машину —</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>{v.plateNumber || "Без номеру"} ({tons(v.capacityKg)})</option>
              ))}
            </select>
          </div>
          {!settings.activeVehicleId && (
            <p className="text-yellow-400 text-sm">Оберіть машину — їй передаватимуться координати для пошуку вантажів.</p>
          )}

          <p className="text-sm">
            {!isOnline && <span className="text-zinc-400">⚪ Ви офлайн — координати не передаються. Увімкніть «Я онлайн».</span>}
            {isOnline && state.kind === "waiting" && <span className="text-zinc-300">⏳ Визначаємо місцезнаходження...</span>}
            {isOnline && state.kind === "ok" && (
              <span className="text-green-400">
                🟢 Передається{state.city ? ` · ${state.city}` : ""} · оновлено {new Date(state.at).toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit" })}
                {state.accuracy != null ? ` · точність ±${state.accuracy} м` : ""}
              </span>
            )}
            {isOnline && state.kind === "off" && <span className="text-zinc-400">⏳ Вмикаємо...</span>}
            {state.kind === "denied" && (
              <span className="text-red-400">
                🔒 Браузер заборонив доступ до геолокації. Дозвольте його в налаштуваннях сайту (значок замка біля адреси) і оновіть сторінку.
              </span>
            )}
            {state.kind === "unsupported" && <span className="text-red-400">Цей браузер не підтримує геолокацію.</span>}
            {state.kind === "error" && <span className="text-yellow-400">⚠️ {state.message}</span>}
          </p>
          {settings.locationAt && state.kind !== "ok" && (
            <p className="text-zinc-500 text-xs">Остання точка: {new Date(settings.locationAt).toLocaleString("uk-UA")}</p>
          )}

          <button disabled={busy} onClick={disable} className="text-sm text-red-400 hover:underline">
            Вимкнути геолокацію
          </button>
        </div>
      )}

      {note && <p className="text-red-400 text-sm mt-2">{note}</p>}
      <p className="text-zinc-600 text-xs mt-3">
        Браузер передає координати, лише поки сайт відкритий. На iPhone — поки екран увімкнений і вкладка активна.
      </p>
    </div>
  );
}
