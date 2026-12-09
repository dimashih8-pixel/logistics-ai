"use client";
import { useState, useEffect, useMemo } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { CargoFilters, CargoFilterState } from "./components/CargoFilters";
import { bodyTypeLabel, tons } from "../../../../lib/labels";
import { RiskBadge } from "../../../../components/RiskBadge";
import { RouteMap } from "../../../../components/RouteMap";

const initialFilters: CargoFilterState = {
  fromCity: "",
  toCity: "",
  bodyType: "",
  weightMin: "",
  weightMax: "",
  volumeMin: "",
  volumeMax: "",
};

export default function SearchCargoPage() {
  const { data: session } = useSession();
  
  const [cargos, setCargos] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState<CargoFilterState>(initialFilters);

  const [selectedCargo, setSelectedCargo] = useState<any | null>(null);
  const [offerPrice, setOfferPrice] = useState("");
  const [myVehicles, setMyVehicles] = useState<any[]>([]);
  const [offerStatus, setOfferStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [offerError, setOfferError] = useState("");

  useEffect(() => {
    async function fetchCargos() {
      try {
        const res = await fetch("/api/cargos");
        if (!res.ok) throw new Error(`Помилка сервера: ${res.status}`);
        const data = await res.json();
        if (Array.isArray(data)) setCargos(data);
        else throw new Error("Сервер повернув неправильний формат даних");
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    fetchCargos();
  }, []);

  useEffect(() => {
    if (session?.user?.id) {
      fetch(`/api/vehicles?carrierId=${session.user.id}`)
        .then(res => res.json())
        .then(data => {
          if (Array.isArray(data)) {
            setMyVehicles(data.filter((v: any) => v.isAvailable && v.status !== "IN_REPAIR"));
          }
        });
    }
  }, [session]);

  // Машину для пропозиції обираємо автоматично: вільна, кузов підходить,
  // вантажопідйомності вистачає; з кількох — та, що найближча до ваги (менше порожнього місця).
  const pickVehicle = (cargo: any) => {
    const suitable = myVehicles
      .filter((v) => (cargo.bodyType === "OTHER" || v.type === cargo.bodyType) && v.capacityKg >= cargo.weightKg)
      .sort((a, b) => a.capacityKg - b.capacityKg);
    return suitable[0] ?? null;
  };
  const autoVehicle = selectedCargo ? pickVehicle(selectedCargo) : null;

  const isCarrier = session?.user?.role === "CARRIER";

  const filteredCargos = useMemo(() => {
    return cargos.filter((cargo) => {
      const matchFrom = cargo.fromCity.toLowerCase().includes(filters.fromCity.toLowerCase());
      const matchTo = cargo.toCity.toLowerCase().includes(filters.toCity.toLowerCase());
      const matchBody = !filters.bodyType || cargo.bodyType === filters.bodyType;

      const weight = Number(cargo.weightKg) || 0;
      const matchWeightMin = !filters.weightMin || weight >= Number(filters.weightMin) * 1000;
      const matchWeightMax = !filters.weightMax || weight <= Number(filters.weightMax) * 1000;

      const volume = Number(cargo.volumeM3) || 0;
      const matchVolumeMin = !filters.volumeMin || volume >= Number(filters.volumeMin);
      const matchVolumeMax = !filters.volumeMax || volume <= Number(filters.volumeMax);

      return matchFrom && matchTo && matchBody && matchWeightMin && matchWeightMax && matchVolumeMin && matchVolumeMax;
    });
  }, [cargos, filters]);

  const handleSendOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCargo || !session?.user?.id) return;
    
    setOfferStatus("loading");
    try {
      const res = await fetch("/api/offers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cargoId: selectedCargo.id,
          vehicleId: autoVehicle?.id,
          price: Number(offerPrice),
        }),
      });

      if (res.ok) {
        setOfferStatus("success");
        setTimeout(() => {
          setSelectedCargo(null);
          setOfferPrice("");
          setOfferStatus("idle");
        }, 2000);
      } else {
        const data = await res.json().catch(() => ({}));
        setOfferError(data.error || "");
        setOfferStatus("error");
      }
    } catch (err) {
      setOfferStatus("error");
    }
  };

  if (loading) return <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">Завантаження...</div>;

  return (
    <div className="relative min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-6xl mx-auto">
        <div className="flex justify-between items-center mb-6">
          <h1 className="text-4xl font-bold text-white">
            Доступні вантажі <span className="text-lg text-zinc-500 ml-3">({filteredCargos.length})</span>
          </h1>
          <Link href="/uk/dashboard" className="text-zinc-400 hover:text-white transition">
            ← Назад до кабінету
          </Link>
        </div>

        <CargoFilters filters={filters} onChange={setFilters} />

        {error && <div className="bg-red-500/20 border border-red-500 text-red-500 p-4 rounded-xl mb-6"><p>{error}</p></div>}

        {filteredCargos.length === 0 && !error && (
          <div className="text-center py-20">
            <p className="text-zinc-400 text-lg">За вашими фільтрами вантажів не знайдено.</p>
            <button onClick={() => setFilters(initialFilters)} className="mt-4 text-blue-400 hover:underline">Скинути фільтри</button>
          </div>
        )}

        {filteredCargos.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredCargos.map((cargo) => (
              <div key={cargo.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex flex-col hover:border-zinc-600 transition-all">
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <h3 className="text-2xl font-bold text-white">{cargo.fromCity} → {cargo.toCity} <RiskBadge on={cargo.riskZone} /></h3>
                    <p className="text-zinc-400 text-sm mt-1">{cargo.title}</p>
                    {cargo.distanceKm != null && (
                      <p className="text-zinc-500 text-xs mt-1">📏 {cargo.distanceIsRoad ? "" : "≈ "}{cargo.distanceKm} км{cargo.distanceIsRoad ? " по дорозі" : ""}</p>
                    )}
                  </div>
                  <span className="px-3 py-1 bg-blue-600/20 text-blue-400 rounded-full text-sm font-bold">
                    {session 
                      ? (cargo.priceOffered ? `${cargo.priceOffered} грн` : "За домовленістю")
                      : "Ціна прихована"
                    }
                  </span>
                </div>

                <div className="mt-auto pt-4 border-t border-zinc-800 grid grid-cols-2 gap-2 text-sm text-zinc-300">
                  <div>⚖️ Вага: <span className="font-bold">{tons(cargo.weightKg)}</span></div>
                  <div>🚚 Кузов: <span className="font-bold">{bodyTypeLabel(cargo.bodyType)}</span></div>
                  <div>📅 Дата: <span className="font-bold">{new Date(cargo.loadingDate).toLocaleDateString('uk-UA')}</span></div>
                  <div>👤 Замовник: <span className="font-bold">{cargo.customer?.name || "Анонім"}</span></div>
                  
                  {session ? (
                    <>
                      <div className="col-span-2 mt-1 text-zinc-500 text-xs">
                        🔒 Контакти замовника відкриються після підтвердження замовлення
                      </div>
                      {cargo.customerId === session.user?.id ? (
                        <p className="mt-4 col-span-2 text-center text-zinc-500 text-sm">Це ваш вантаж</p>
                      ) : isCarrier ? (
                        <button
                          onClick={() => setSelectedCargo(cargo)}
                          className="mt-4 w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 rounded-xl transition-all col-span-2"
                        >
                          Запропонувати ціну
                        </button>
                      ) : (
                        <p className="mt-4 col-span-2 text-center text-zinc-500 text-sm">Пропонувати ціну можуть лише перевізники</p>
                      )}
                    </>
                  ) : (
                    <div className="col-span-2 mt-2 text-center text-zinc-500 text-xs">
                      <p>📞 Контакти та можливість запропонувати ціну доступні після <a href="/uk/login" className="text-blue-400 underline">входу</a> або <a href="/uk/register" className="text-blue-400 underline">реєстрації</a>.</p>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* МОДАЛЬНОЕ ОКНО ТОРГА */}
      {selectedCargo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-zinc-900 border border-zinc-700 rounded-3xl w-full max-w-md p-6 md:p-8 shadow-2xl relative max-h-[92vh] overflow-y-auto">
            <button onClick={() => setSelectedCargo(null)} className="absolute top-4 right-4 text-zinc-400 hover:text-white">✕</button>
            
            <h2 className="text-2xl font-bold text-white mb-2">Ваша пропозиція</h2>
            <p className="text-zinc-400 mb-4">{selectedCargo.fromCity} → {selectedCargo.toCity}</p>
            <RouteMap cargoId={selectedCargo.id} className="mb-5" />

            {offerStatus === "success" ? (
              <div className="text-center py-8">
                <div className="text-5xl mb-4">✅</div>
                <p className="text-green-400 font-bold text-xl">Пропозицію надіслано!</p>
                <p className="text-zinc-400 mt-2">Замовник побачить її у своєму кабінеті.</p>
              </div>
            ) : (
              <form onSubmit={handleSendOffer} className="space-y-4">
                <div>
                  <label className="block text-zinc-300 mb-2">Ваша ціна (грн)</label>
                  <input 
                    type="number" 
                    required 
                    placeholder={selectedCargo.priceOffered ? `Очікується: ${selectedCargo.priceOffered} грн` : "Введіть ціну"}
                    value={offerPrice}
                    onChange={(e) => setOfferPrice(e.target.value)}
                    className="w-full p-3 bg-zinc-800 text-white rounded-lg border border-zinc-700 focus:ring-2 focus:ring-blue-500 outline-none" 
                  />
                </div>

                <div className="text-sm">
                  {autoVehicle ? (
                    <p className="text-zinc-300">
                      🚚 Поїде: <span className="font-bold text-white">{autoVehicle.plateNumber || bodyTypeLabel(autoVehicle.type)}</span>
                      {" "}({bodyTypeLabel(autoVehicle.type)}, {tons(autoVehicle.capacityKg)})
                    </p>
                  ) : null}
                  {autoVehicle && (
                    <p className="text-zinc-400 mt-1">
                      ⏱ Простій:{" "}
                      {autoVehicle.waitRatePerHour != null
                        ? `${autoVehicle.waitRatePerHour} грн/год після першої безкоштовної години`
                        : "ставку не вказано — простій не оплачуватиметься. Вкажіть її в «Мій автопарк»."}
                    </p>
                  )}
                  {!autoVehicle && (
                    <div className="text-red-400 p-2 bg-red-400/10 rounded">
                      {myVehicles.length === 0
                        ? "У вас немає вільних машин. Додайте машину або поверніть її з ремонту."
                        : `Немає вільної машини з кузовом «${bodyTypeLabel(selectedCargo.bodyType)}» і вантажопідйомністю від ${tons(selectedCargo.weightKg)}.`}
                    </div>
                  )}
                </div>

                {offerStatus === "error" && <p className="text-red-500 text-sm">{offerError || "Помилка. Спробуйте ще раз."}</p>}

                <button 
                  type="submit" 
                  disabled={offerStatus === "loading" || !autoVehicle} 
                  className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold py-3 rounded-lg transition mt-2"
                >
                  {offerStatus === "loading" ? "Відправка..." : "Відправити пропозицію"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}