"use client";
import { useEffect, useRef } from "react";
import { useSession } from "next-auth/react";

/**
 * Фонова передача геолокації водія, поки відкрита будь-яка сторінка сайту.
 * Працює тільки якщо: користувач — перевізник, він дав згоду (gpsEnabled) і він онлайн.
 * Надсилає точку не частіше разу на хвилину. Стан для карточки в кабінеті
 * передається подією "gps-status".
 *
 * Обмеження браузерів: коли вкладку закрито або телефон заблоковано (особливо iPhone),
 * браузер перестає віддавати координати. Для фонового стеження потрібен мобільний застосунок.
 */

export type GpsState =
  | { kind: "off" }
  | { kind: "waiting" }
  | { kind: "ok"; at: string; city: string | null; accuracy: number | null }
  | { kind: "denied" }
  | { kind: "unsupported" }
  | { kind: "error"; message: string };

export const emitGps = (state: GpsState) => {
  try {
    (window as any).__gpsState = state;
    window.dispatchEvent(new CustomEvent("gps-status", { detail: state }));
  } catch {}
};

const SEND_EVERY_MS = 60_000;

export function GpsTracker() {
  const { data: session } = useSession();
  const isCarrier = session?.user?.role === "CARRIER";
  const watchId = useRef<number | null>(null);
  const lastSent = useRef(0);

  useEffect(() => {
    if (!isCarrier) return;
    let cancelled = false;

    const stopWatch = () => {
      if (watchId.current != null) navigator.geolocation?.clearWatch(watchId.current);
      watchId.current = null;
    };

    const send = async (pos: GeolocationPosition) => {
      if (Date.now() - lastSent.current < SEND_EVERY_MS) return;
      lastSent.current = Date.now();
      const res = await fetch("/api/location", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      }).catch(() => null);
      if (!res) return emitGps({ kind: "error", message: "немає зв'язку з сервером" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && !data.skipped) {
        emitGps({ kind: "ok", at: data.at, city: data.city ?? null, accuracy: Math.round(pos.coords.accuracy) });
      } else if (!res.ok) {
        emitGps({ kind: "error", message: data.error || "помилка" });
      }
    };

    const sync = async () => {
      const [gpsRes, statusRes] = await Promise.all([
        fetch("/api/location").catch(() => null),
        fetch("/api/status/get").catch(() => null),
      ]);
      if (cancelled || !gpsRes?.ok) return;
      const gps = await gpsRes.json();
      const online = statusRes?.ok ? (await statusRes.json()).isOnline : false;

      if (!gps.gpsEnabled || !online) {
        stopWatch();
        emitGps({ kind: "off" });
        return;
      }
      if (!("geolocation" in navigator)) return emitGps({ kind: "unsupported" });
      if (watchId.current != null) return; // вже стежимо

      emitGps({ kind: "waiting" });
      lastSent.current = 0;
      watchId.current = navigator.geolocation.watchPosition(
        (pos) => send(pos),
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            stopWatch();
            emitGps({ kind: "denied" });
          } else {
            emitGps({ kind: "error", message: err.message || "не вдалося визначити місцезнаходження" });
          }
        },
        { enableHighAccuracy: false, maximumAge: 30_000, timeout: 30_000 }
      );
    };

    sync();
    // Реагуємо на зміни налаштувань з кабінету і періодично звіряємося з сервером
    const onChange = () => sync();
    window.addEventListener("gps-settings-changed", onChange);
    const t = setInterval(sync, 60_000);

    return () => {
      cancelled = true;
      clearInterval(t);
      window.removeEventListener("gps-settings-changed", onChange);
      stopWatch();
    };
  }, [isCarrier]);

  return null;
}
