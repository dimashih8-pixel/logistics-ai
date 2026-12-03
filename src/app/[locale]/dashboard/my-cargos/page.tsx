"use client";
import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
const translateStatus = (status: string) => {
  const statuses: Record<string, string> = {
    PUBLISHED: "Опубліковано",
    CARRIER_SELECTED: "Обрано перевізника",
    CONFIRMED: "Підтверджено",
    IN_TRANSIT: "В дорозі",
    DELIVERED: "Доставлено",
    COMPLETED: "Завершено",
    CANCELLED: "Скасовано",
  };
  return statuses[status] || status;
};

export default function MyCargosPage() {
  const { data: session } = useSession();
  const [cargos, setCargos] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (session?.user?.id) {
      fetch(`/api/cargos?customerId=${session.user.id}`)
        .then((res) => res.json())
        .then((data) => {
          if (Array.isArray(data)) setCargos(data);
          setLoading(false);
        });
    }
  }, [session]);

  return (
    <div className="min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-6xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-4xl font-bold text-white">Мої вантажі</h1>
          <Link href="/uk/dashboard/create-cargo" className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-xl transition font-bold">
            + Створити вантаж
          </Link>
        </div>

        {loading ? (
          <p className="text-zinc-400">Завантаження...</p>
        ) : cargos.length === 0 ? (
          <p className="text-zinc-400">У вас ще немає створених вантажів.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {cargos.map((cargo) => (
              <div key={cargo.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex flex-col hover:border-blue-500 transition-all group relative">
                
                {/* Ссылка на детали груза */}
                <Link href={`/uk/dashboard/my-cargos/${cargo.id}`} className="block">
                  <div className="flex justify-between items-start mb-4">
                    <div>
                      <h3 className="text-2xl font-bold text-white group-hover:text-blue-400 transition-colors">
                        {cargo.fromCity} → {cargo.toCity}
                      </h3>
                      <p className="text-zinc-400 text-sm mt-1">{cargo.title}</p>
                    </div>
                    <span className="px-3 py-1 bg-blue-600/20 text-blue-400 rounded-full text-sm font-bold">
                      {cargo.priceOffered ? `${cargo.priceOffered} грн` : "Договірна"}
                    </span>
                  </div>
                  <div className="mt-auto pt-4 border-t border-zinc-800 text-sm text-zinc-300">
                    <p>Статус: <span className="font-bold text-yellow-400">{translateStatus(cargo.status)}</span></p>
                    <p className="mt-2 text-blue-400 text-xs">Натисніть, щоб переглянути пропозиції →</p>
                  </div>
                </Link>

                {/* Кнопка удаления (вне ссылки) */}
                <button 
                  onClick={async () => {
                    if (confirm("Ви впевнені, що хочете видалити цей вантаж?")) {
                      const res = await fetch(`/api/cargos/${cargo.id}`, { method: "DELETE" });
                      if (res.ok) window.location.reload();
                    }
                  }}
                  className="mt-3 text-red-400 text-xs font-bold hover:text-red-300 transition-colors self-start"
                >
                  🗑 Видалити
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}