"use client";
import { useEffect, useRef, useState } from "react";

// Карта маршруту вантажу: завантаження -> розвантаження по дорогах, за потреби — де зараз машина.
// Leaflet підвантажується з CDN лише на сторінках з картою (без зайвих пакетів у збірці).
const LEAFLET_JS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";

// 1 вагова рамка, 2–4 вагові рамки, 5+ вагових рамок
const wimWord = (n: number) => {
  const d = n % 10, h = n % 100;
  if (d === 1 && h !== 11) return `${n} вагова рамка`;
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return `${n} вагові рамки`;
  return `${n} вагових рамок`;
};

let leafletPromise: Promise<any> | null = null;
function loadLeaflet(): Promise<any> {
  if (typeof window === "undefined") return Promise.reject();
  if ((window as any).L) return Promise.resolve((window as any).L);
  if (!leafletPromise) {
    leafletPromise = new Promise((resolve, reject) => {
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = LEAFLET_CSS;
      document.head.appendChild(css);
      const js = document.createElement("script");
      js.src = LEAFLET_JS;
      js.async = true;
      js.onload = () => resolve((window as any).L);
      js.onerror = () => {
        leafletPromise = null;
        reject(new Error("Leaflet не завантажився"));
      };
      document.head.appendChild(js);
    });
  }
  return leafletPromise;
}

type Truck = { lat: number; lng: number; label?: string } | null;

const pin = (L: any, color: string, text: string) =>
  L.divIcon({
    className: "",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:${color};border:3px solid #0b1220;box-shadow:0 2px 8px rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;font:700 12px system-ui;color:#0b1220">${text}</div>`,
  });

export function RouteMap({ cargoId, truck = null, className = "" }: { cargoId: string; truck?: Truck; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const truckMarker = useRef<any>(null);
  const [state, setState] = useState<"loading" | "ok" | "none">("loading");
  const [straight, setStraight] = useState(false);
  const [wims, setWims] = useState<{ name: string; info: string; group: string }[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [L, data] = await Promise.all([loadLeaflet(), fetch(`/api/cargos/${cargoId}/route-line`).then((r) => r.json())]);
        if (cancelled || !box.current) return;
        if (!data?.ok) return setState("none");

        const m = L.map(box.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false });
        map.current = m;
        // Плитки OpenStreetMap (без ключа); темними їх робить CSS-фільтр .map-dark
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 18,
          className: "map-dark-tiles",
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        }).addTo(m);

        const from: [number, number] = [data.from.lat, data.from.lng];
        const to: [number, number] = [data.to.lat, data.to.lng];
        const line: [number, number][] = data.line || [from, to];
        setStraight(!data.line);
        // Жовта «дорожня розмітка» поверх темної карти
        L.polyline(line, { color: "#0b1220", weight: 8, opacity: 0.7 }).addTo(m);
        L.polyline(line, { color: "#facc15", weight: 4, dashArray: data.line ? undefined : "8 8" }).addTo(m);
        // Вагові рамки WIM на маршруті
        const esc = (t: string) => String(t).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch] as string));
        for (const w of data.wims || []) {
          const icon = L.divIcon({
            className: "",
            iconSize: [26, 26],
            iconAnchor: [13, 13],
            html: '<div style="width:26px;height:26px;border-radius:6px;background:#ef4444;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;font-size:14px">⚖️</div>',
          });
          L.marker([w.lat, w.lng], { icon })
            .addTo(m)
            .bindTooltip(`<b>Вагова рамка: ${esc(w.name)}</b>${w.group ? `<br>${esc(w.group)}` : ""}${w.info ? `<br>${esc(w.info)}` : ""}`);
        }
        setWims(data.wims || []);
        L.marker(from, { icon: pin(L, "#facc15", "A") }).addTo(m).bindTooltip(`Завантаження: ${data.from.city}`);
        L.marker(to, { icon: pin(L, "#ffffff", "B") }).addTo(m).bindTooltip(`Розвантаження: ${data.to.city}`);

        const bounds = L.latLngBounds(line);
        if (truck) bounds.extend([truck.lat, truck.lng]);
        const fit = () => {
          m.invalidateSize();
          m.fitBounds(bounds, { padding: [30, 30] });
        };
        fit();
        // Контейнер міг ще не мати розміру (модальне вікно, анімація) — підганяємо ще раз
        setTimeout(fit, 300);
        setState("ok");
      } catch {
        if (!cancelled) setState("none");
      }
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      truckMarker.current = null;
    };
  }, [cargoId]);

  // Машина: окремо, щоб оновлювалась без перемальовування карти
  useEffect(() => {
    const L = (window as any).L;
    if (!L || !map.current) return;
    if (!truck) {
      truckMarker.current?.remove();
      truckMarker.current = null;
      return;
    }
    const icon = L.divIcon({
      className: "",
      iconSize: [34, 34],
      iconAnchor: [17, 17],
      html: '<div style="width:34px;height:34px;border-radius:9999px;background:#2563eb;border:3px solid #fff;box-shadow:0 0 0 6px rgba(37,99,235,.3);display:flex;align-items:center;justify-content:center;font-size:17px">🚚</div>',
    });
    if (truckMarker.current) truckMarker.current.setLatLng([truck.lat, truck.lng]);
    else truckMarker.current = L.marker([truck.lat, truck.lng], { icon, zIndexOffset: 1000 }).addTo(map.current);
    if (truck.label) truckMarker.current.bindTooltip(truck.label);
  }, [truck?.lat, truck?.lng, truck?.label, state]);

  if (state === "none") return null;
  return (
    <div className={className}>
      {wims.length > 0 && (
        <div className="mb-2 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-100">
          ⚖️ На маршруті {wimWord(wims.length)} (WIM) — вони зважують у русі, перевантаження штрафується.
          <span className="block text-red-200/80 mt-1">{wims.map((w) => w.name).join(" · ")}</span>
        </div>
      )}
      <div ref={box} className="w-full h-64 md:h-80 rounded-2xl overflow-hidden border border-zinc-800 bg-zinc-900 z-0" />
      <p className="text-xs text-zinc-500 mt-2">
        {state === "loading" ? "Завантажуємо карту…" : straight ? "Маршрут по дорогах не побудовано — показано напрямок по прямій." : "Маршрут по дорогах для вантажівки."}
        {truck ? " 🚚 — де зараз машина." : ""}
      </p>
    </div>
  );
}
