"use client";
import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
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

export default function CargoDetailsPage() {
  const { id } = useParams();
  const router = useRouter();
  const [cargo, setCargo] = useState<any>(null);
  const [offers, setOffers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (id) {
      // Загружаем груз и предложения к нему
      Promise.all([
        fetch(`/api/cargos/${id}`).then(res => res.json()),
        fetch(`/api/offers?cargoId=${id}`).then(res => res.json())
      ]).then(([cargoData, offersData]) => {
        setCargo(cargoData?.error ? null : cargoData);
        setOffers(Array.isArray(offersData) ? offersData : []);
        setLoading(false);
      }).catch(() => setLoading(false));
    }
  }, [id]);

  const handleAccept = async (offer: any) => {
    if (!confirm(`Прийняти пропозицію за ${offer.price} грн?`)) return;

    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Сервер сам берёт перевозчика, машину и цену из предложения
      body: JSON.stringify({ offerId: offer.id }),
    });

    if (res.ok) {
      alert("Замовлення успішно створено!");
      router.push("/uk/dashboard"); // Возвращаемся в кабинет
    } else {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Помилка створення замовлення");
    }
  };

  if (loading) return <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">Завантаження...</div>;
  if (!cargo) return <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">Вантаж не знайдено</div>;

  return (
    <div className="min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-bold text-white">Вантаж: {cargo.fromCity} → {cargo.toCity}</h1>
          <Link href="/uk/dashboard/my-cargos" className="text-zinc-400 hover:text-white">← Назад</Link>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 mb-8">
          <h2 className="text-xl font-bold text-white mb-2">{cargo.title}</h2>
          <p className="text-zinc-400">Вага: {cargo.weightKg} кг | Об'єм: {cargo.volumeM3 || "-"} м³</p>
          <p className="text-zinc-400">Статус: <span className="text-yellow-400 font-bold">{translateStatus(cargo.status)}</span></p>
        </div>

        <h2 className="text-2xl font-bold text-white mb-4">Пропозиції від перевізників ({offers.length})</h2>
        
        {offers.length === 0 ? (
          <p className="text-zinc-400">Поки що немає пропозицій.</p>
        ) : (
          <div className="space-y-4">
                       {offers.map((offer) => (
              <div key={offer.id} className="bg-zinc-900 border border-zinc-700 rounded-2xl p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:border-blue-500 transition-all">
                <div className="flex-1">
                  <h3 className="text-xl font-bold text-white">{offer.vehicle?.plateNumber || "Автомобіль"}</h3>
                  <p className="text-zinc-400 text-sm">Тип: {offer.vehicle?.type} | Вага: {offer.vehicle?.capacityKg} кг</p>
                  <p className="text-zinc-500 text-xs mt-1">Водій: {offer.carrier?.name || "Невідомо"}</p>
                </div>
                <div className="text-right flex flex-col items-end gap-2">
                  <p className="text-2xl font-bold text-green-400">{offer.price} грн</p>
                  {cargo.status === "PUBLISHED" ? (
                    <button 
                      onClick={() => handleAccept(offer)}
                      className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-6 rounded-xl transition"
                    >
                      Прийняти пропозицію
                    </button>
                  ) : (
                    <span className="text-zinc-500 text-sm">Завантаження закрито</span>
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