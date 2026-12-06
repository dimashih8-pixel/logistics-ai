"use client";
import { useState, useEffect, useMemo } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { CargoFilters, CargoFilterState } from "../dashboard/search-cargo/components/CargoFilters";

const initialFilters: CargoFilterState = {
  fromCity: "",
  toCity: "",
  bodyType: "",
  weightMin: "",
  weightMax: "",
  volumeMin: "",
  volumeMax: "",
};

export default function PublicSearchPage() {
  const { data: session } = useSession();
  
  const [cargos, setCargos] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState<CargoFilterState>(initialFilters);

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

  const filteredCargos = useMemo(() => {
    return cargos.filter((cargo) => {
      const matchFrom = cargo.fromCity.toLowerCase().includes(filters.fromCity.toLowerCase());
      const matchTo = cargo.toCity.toLowerCase().includes(filters.toCity.toLowerCase());
      const matchBody = !filters.bodyType || cargo.bodyType === filters.bodyType;

      const weight = Number(cargo.weightKg) || 0;
      const matchWeightMin = !filters.weightMin || weight >= Number(filters.weightMin);
      const matchWeightMax = !filters.weightMax || weight <= Number(filters.weightMax);

      const volume = Number(cargo.volumeM3) || 0;
      const matchVolumeMin = !filters.volumeMin || volume >= Number(filters.volumeMin);
      const matchVolumeMax = !filters.volumeMax || volume <= Number(filters.volumeMax);

      return matchFrom && matchTo && matchBody && matchWeightMin && matchWeightMax && matchVolumeMin && matchVolumeMax;
    });
  }, [cargos, filters]);

  if (loading) return <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">Завантаження...</div>;

  return (
    <div className="relative min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-6xl mx-auto">
        <div className="flex justify-between items-center mb-6">
          <h1 className="text-4xl font-bold text-white">
            Доступні вантажі <span className="text-lg text-zinc-500 ml-3">({filteredCargos.length})</span>
          </h1>
          <Link href="/uk" className="text-zinc-400 hover:text-white transition">
            ← На головну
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
          <div className="grid grid-cols-1 gap-6">
            {filteredCargos.map((cargo) => (
              <div key={cargo.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:border-zinc-600 transition-all">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <h3 className="text-2xl font-bold text-white">{cargo.fromCity} → {cargo.toCity}</h3>
                    <span className="px-2 py-1 bg-zinc-800 text-zinc-400 text-xs rounded">{cargo.bodyType}</span>
                  </div>
                  <p className="text-zinc-400 text-sm">{cargo.title}</p>
                  <div className="flex gap-4 text-sm text-zinc-300 mt-2">
                    <span>⚖️ {cargo.weightKg} кг</span>
                    <span>📅 {new Date(cargo.loadingDate).toLocaleDateString('uk-UA')}</span>
                  </div>
                </div>
                
                <div className="text-right">
                  <p className="text-2xl font-bold text-green-400">
                    {session ? (cargo.priceOffered ? `${cargo.priceOffered} грн` : "Договірна") : "Ціна прихована"}
                  </p>
                  {session ? (
                    <Link href={`/uk/dashboard/search-cargo`} className="mt-2 inline-block bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-6 rounded-xl transition">
                      Запропонувати ціну
                    </Link>
                  ) : (
                    <Link href="/uk/login" className="mt-2 inline-block text-blue-400 text-sm hover:underline">
                      Увійдіть, щоб запропонувати ціну →
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}