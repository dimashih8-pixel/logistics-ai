"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { bodyTypeLabel, tons } from "../../../lib/labels";
import { RiskBadge } from "../../../components/RiskBadge";

export default function PublicSearchPage() {
  const [cargos, setCargos] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function fetchCargos() {
      try {
        const res = await fetch("/api/cargos");
        if (!res.ok) throw new Error("Помилка завантаження");
        const data = await res.json();
        setCargos(Array.isArray(data) ? data : []);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    fetchCargos();
  }, []);

  if (loading) return <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">Завантаження...</div>;
  if (error) return <div className="min-h-screen bg-zinc-950 text-red-500 flex items-center justify-center">{error}</div>;

  return (
    <div className="min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-6xl mx-auto">
        <div className="flex justify-between items-center mb-6">
          <h1 className="text-4xl font-bold text-white">Доступні вантажі</h1>
          <Link href="/uk" className="text-zinc-400 hover:text-white">← На головну</Link>
        </div>

        {cargos.length === 0 ? (
          <p className="text-zinc-400">Немає доступних вантажів.</p>
        ) : (
          <div className="grid gap-4">
            {cargos.map((cargo) => (
              <div key={cargo.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                  <h3 className="text-2xl font-bold text-white">{cargo.fromCity} → {cargo.toCity} <RiskBadge on={cargo.riskZone} /></h3>
                  <p className="text-zinc-400">{cargo.title}</p>
                  <p className="text-sm text-zinc-500 mt-1">⚖️ {tons(cargo.weightKg)} | 🚚 {bodyTypeLabel(cargo.bodyType)}</p>
                </div>
                <div className="text-right">
                  <p className="text-xl font-bold text-green-400">{cargo.priceOffered ? `${cargo.priceOffered} грн` : "Ціна прихована"}</p>
                  <Link href="/uk/login" className="text-blue-400 text-sm hover:underline">Увійдіть, щоб запропонувати ціну →</Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}