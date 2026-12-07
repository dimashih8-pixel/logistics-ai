"use client";
import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";

export default function MyOffersPage() {
  const { data: session } = useSession();
  const [offers, setOffers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (session?.user?.id) {
      fetch(`/api/offers?carrierId=${session.user.id}`)
        .then((res) => res.json())
        .then((data) => {
          if (Array.isArray(data)) setOffers(data);
          setLoading(false);
        });
    }
  }, [session]);

  return (
    <div className="min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-6xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-2xl md:text-4xl font-bold text-white">Мої пропозиції</h1>
          <Link href="/uk/dashboard" className="text-zinc-400 hover:text-white transition">
            ← Назад до кабінету
          </Link>
        </div>

        {loading ? (
          <p className="text-zinc-400">Завантаження...</p>
        ) : offers.length === 0 ? (
          <p className="text-zinc-400">Ви ще не надсилали пропозицій.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {offers.map((offer) => (
              <div key={offer.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex flex-col">
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <h3 className="text-2xl font-bold text-white">
                      {offer.cargo.fromCity} → {offer.cargo.toCity}
                    </h3>
                    <p className="text-zinc-400 text-sm mt-1">{offer.cargo.title}</p>
                  </div>
                  <span className={`px-3 py-1 rounded-full text-sm font-bold whitespace-nowrap ${
                    offer.status === "accepted" ? "bg-green-500/20 text-green-400" :
                    offer.status === "selected" ? "bg-blue-500/20 text-blue-400" :
                    offer.status === "rejected" || offer.status === "declined" ? "bg-red-500/20 text-red-400" :
                    "bg-yellow-500/20 text-yellow-400"
                  }`}>
                    {offer.status === "accepted" ? "Прийнято" :
                     offer.status === "selected" ? "Вас обрали" :
                     offer.status === "declined" ? "Ви відмовилися" :
                     offer.status === "rejected" ? "Відхилено" : "На розгляді"}
                  </span>
                </div>
                <div className="mt-auto pt-4 border-t border-zinc-800 text-sm text-zinc-300">
                  <p>Ваша ціна: <span className="font-bold text-white">{offer.price} грн</span></p>
                  <p>Машина: <span className="font-bold text-white">{offer.vehicle?.plateNumber || "Не вказано"}</span></p>
                  <p>Замовник: <span className="font-bold text-white">{offer.cargo.customer?.name || "Анонім"}</span></p>
                  <p>Телефон: <span className="text-blue-400">{offer.cargo.contactPhone || offer.cargo.customer?.phone || "🔒 Після підтвердження"}</span></p>
                  {offer.cargo.order && (
                    <Link href={`/uk/dashboard/my-orders/${offer.cargo.order.id}`} className="inline-block mt-3 text-blue-400 hover:underline font-bold">
                      {offer.status === "selected" ? "Підтвердити або відмовитися →" : "Відкрити замовлення →"}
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