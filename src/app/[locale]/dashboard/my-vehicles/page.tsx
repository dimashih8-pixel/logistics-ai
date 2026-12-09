"use client";
import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { bodyTypeLabel, tons } from "../../../../lib/labels";
import { suggestWaitRate } from "../../../../lib/downtime";

export default function MyVehiclesPage() {
  const { data: session } = useSession();
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<string>("ALL");

  useEffect(() => {
    if (session?.user?.id) {
            fetch(`/api/vehicles?carrierId=${session.user.id}`)
        .then((res) => res.json())
        .then((data) => {
          if (Array.isArray(data)) {
            setVehicles(data);
          }
          setLoading(false);
        });
    }
  }, [session]);

  const deleteVehicle = async (id: string) => {
    if (confirm("Ви впевнені, що хочете видалити цю машину?")) {
      const res = await fetch(`/api/vehicles?id=${id}`, { method: "DELETE" });
      if (res.ok) window.location.reload();
      else alert((await res.json().catch(() => ({}))).error || "Помилка видалення");
    }
  };

  // Де зараз машина — від цього залежить пошук вантажів за радіусом
  const changeLocation = async (id: string, current?: string | null) => {
    const city = window.prompt("Де зараз машина? Місто або село:", current || "");
    if (!city || !city.trim()) return;
    const res = await fetch("/api/vehicles", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vehicleId: id, currentCity: city.trim() }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return alert(data.error || "Помилка");
    if (!data.located) alert(data.message);
    window.location.reload();
  };

  const changeWaitRate = async (id: string, current: number | null, capacityKg: number) => {
    const input = window.prompt(
      "Ставка простою, грн за годину (перша година безкоштовна). Порожньо — не оплачується:",
      current != null ? String(current) : String(suggestWaitRate(capacityKg))
    );
    if (input === null) return;
    const value = input.trim() === "" ? null : Number(input);
    if (value !== null && (!Number.isInteger(value) || value < 0)) return alert("Введіть ціле число гривень");
    const res = await fetch("/api/vehicles", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vehicleId: id, waitRatePerHour: value }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return alert(data.error || "Помилка");
    window.location.reload();
  };

  const toggleRepair = async (id: string, currentStatus: string) => {
    const newStatus = currentStatus === "IN_REPAIR" ? "ACTIVE" : "IN_REPAIR";
    const res = await fetch("/api/vehicles", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vehicleId: id, status: newStatus }),
    });
    if (res.ok) window.location.reload();
  };

  return (
    <div className="min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-6xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-4xl font-bold text-white">Мій автопарк</h1>
          <Link href="/uk/dashboard/add-vehicle" className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-xl transition font-bold">
            + Додати машину
          </Link>
        </div>

        {loading ? (
          <p className="text-zinc-400">Завантаження...</p>
        ) : vehicles.length === 0 ? (
          <p className="text-zinc-400">У вас ще немає доданих машин.</p>
        ) : (
          <>
            {/* Фільтр за типом кузова */}
            <div className="flex flex-wrap gap-2 mb-6">
              {[["ALL", "Усі"], ...[...new Set<string>(vehicles.map((v: any) => String(v.type)))].map((t) => [t, bodyTypeLabel(t)])].map(([key, label]) => {
                const count = key === "ALL" ? vehicles.length : vehicles.filter((v) => v.type === key).length;
                return (
                  <button
                    key={key}
                    onClick={() => setTypeFilter(key)}
                    className={`px-4 py-2 rounded-xl text-sm font-bold border transition ${
                      typeFilter === key ? "bg-blue-600 border-blue-500 text-white" : "bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-600"
                    }`}
                  >
                    {label} <span className="opacity-60">{count}</span>
                  </button>
                );
              })}
            </div>

            {/* Групи за станом: вільні -> у рейсі -> на ремонті; всередині — за типом і тоннажем */}
            {[
              { key: "free", title: "🟢 Вільні", test: (v: any) => v.status !== "IN_REPAIR" && v.isAvailable },
              { key: "busy", title: "🚚 У рейсі", test: (v: any) => v.status !== "IN_REPAIR" && !v.isAvailable },
              { key: "repair", title: "🛠 На ремонті", test: (v: any) => v.status === "IN_REPAIR" },
            ].map((group) => {
              const list = vehicles
                .filter((v) => (typeFilter === "ALL" || v.type === typeFilter) && group.test(v))
                .sort(
                  (a, b) =>
                    bodyTypeLabel(a.type).localeCompare(bodyTypeLabel(b.type), "uk") ||
                    b.capacityKg - a.capacityKg ||
                    String(a.plateNumber || "").localeCompare(String(b.plateNumber || ""), "uk")
                );
              if (list.length === 0) return null;
              return (
                <section key={group.key} className="mb-10">
                  <h2 className="text-xl font-bold text-white mb-4">
                    {group.title} <span className="text-zinc-500 font-normal">({list.length})</span>
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {list.map((v) => (
              <div key={v.id} className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col relative overflow-hidden">
                        <div className="flex justify-between items-start mb-3">
                          <div>
                            <h3 className="text-xl font-bold text-white">{v.plateNumber ? v.plateNumber.toUpperCase() : "Без номеру"}</h3>
                            <p className="text-zinc-400 text-xs mt-1">{bodyTypeLabel(v.type)}</p>
                          </div>
                          <span className={`px-2 py-1 rounded-full text-[10px] font-bold ${
                            v.status === "IN_REPAIR" ? 'bg-yellow-500/20 text-yellow-400' : 
                            v.isAvailable ? 'bg-green-500/20 text-green-400' : 
                            'bg-red-500/20 text-red-400'
                          }`}>
                            {v.status === "IN_REPAIR" ? "На ремонті" : v.isAvailable ? "Вільна" : "Зайнята"}
                          </span>
                        </div>
                        
                        <div className="text-xs text-zinc-300 space-y-1.5 mb-4">
                          <p>⚖️ Вантажопідйомність: <span className="font-bold">{tons(v.capacityKg)}</span></p>
                          <p>
                            ⏱ Простій: <span className="font-bold">{v.waitRatePerHour != null ? `${v.waitRatePerHour} грн/год` : "не вказано"}</span>{" "}
                            <button onClick={() => changeWaitRate(v.id, v.waitRatePerHour, v.capacityKg)} className="text-blue-400 hover:underline">змінити</button>
                          </p>

                          <p>
                            📍 Поточне місто: <span className="font-bold">{v.currentCity ? v.currentCity.charAt(0).toUpperCase() + v.currentCity.slice(1) : "Не вказано"}</span>{" "}
                            <button onClick={() => changeLocation(v.id, v.currentCity)} className="text-blue-400 hover:underline">змінити</button>
                          </p>
                          {v.currentCity && v.currentLat == null && (
                            <p className="text-yellow-400">Місто не знайдено на карті — диспетчер не зможе надсилати цій машині вантажі. Вкажіть місто інакше.</p>
                          )}
                        </div>

                        <div className="mt-auto pt-3 border-t border-zinc-800 flex flex-col gap-2">
                          <button 
                            onClick={() => toggleRepair(v.id, v.status)}
                            className={`w-full text-xs font-bold px-3 py-1.5 rounded-lg transition ${v.status === "IN_REPAIR" ? 'bg-green-600/20 text-green-400 hover:bg-green-600/40' : 'bg-yellow-600/20 text-yellow-400 hover:bg-yellow-600/40'}`}
                          >
                            {v.status === "IN_REPAIR" ? "Зробити активною" : "На ремонт"}
                          </button>

                          <button 
                            onClick={() => deleteVehicle(v.id)}
                            className="w-full text-xs font-bold px-3 py-1.5 rounded-lg bg-red-600/20 text-red-400 hover:bg-red-600/40 transition"
                          >
                            Видалити
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}