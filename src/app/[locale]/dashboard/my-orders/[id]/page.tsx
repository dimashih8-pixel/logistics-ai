"use client";
import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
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

export default function OrderDetailsPage() {
  const { id } = useParams();
  const router = useRouter();
  const { data: session } = useSession();
  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (id) {
      fetch(`/api/orders/${id}`)
        .then((res) => {
          if (!res.ok) throw new Error("Не знайдено");
          return res.json();
        })
        .then((data) => {
          setOrder(data);
          setLoading(false);
        })
        .catch(() => setLoading(false));
    }
  }, [id]);

  const updateStatus = async (newStatus: string) => {
    const res = await fetch(`/api/orders/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus }),
    });

    if (res.ok) {
      setOrder({ ...order, status: newStatus });
    } else {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Помилка оновлення статусу");
    }
  };

  if (loading) return <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">Завантаження...</div>;
  if (!order) return <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">Замовлення не знайдено</div>;

  const isCustomer = session?.user?.id === order.customerId;
  const isCarrier = session?.user?.id === order.carrierId;

  return (
    <div className="min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-bold text-white">Замовлення #{order.id.slice(-6)}</h1>
          <Link href="/uk/dashboard/my-orders" className="text-zinc-400 hover:text-white">← Назад до замовлень</Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
          {/* Информация о грузе */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
            <h2 className="text-xl font-bold text-blue-400 mb-4">Деталі вантажу</h2>
            <p className="text-white mb-2"><span className="text-zinc-400">Маршрут:</span> {order.cargo.fromCity} → {order.cargo.toCity}</p>
            <p className="text-white mb-2"><span className="text-zinc-400">Опис:</span> {order.cargo.title}</p>
            <p className="text-white mb-2"><span className="text-zinc-400">Вага:</span> {order.cargo.weightKg} кг</p>
            <p className="text-white mb-2"><span className="text-zinc-400">Ціна:</span> {order.finalPrice} грн</p>
          </div>

          {/* Информация о сторонах */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
            <h2 className="text-xl font-bold text-blue-400 mb-4">Учасники</h2>
            <div className="space-y-4">
              <div>
                <p className="text-zinc-400 text-sm">Замовник</p>
                <p className="text-white font-bold">{order.customer.name}</p>
                <p className="text-blue-400">{order.customer.phone || "Телефон не вказано"}</p>
              </div>
              <div>
                <p className="text-zinc-400 text-sm">Перевізник</p>
                <p className="text-white font-bold">{order.carrier.name}</p>
                <p className="text-blue-400">{order.carrier.phone || "Телефон не вказано"}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Статус и кнопки управления */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
          <h2 className="text-xl font-bold text-blue-400 mb-4">Статус виконання</h2>
          
          <div className="flex flex-col md:flex-row items-center gap-4 mb-6">
            <span className="px-4 py-2 bg-yellow-500/20 text-yellow-400 rounded-full font-bold text-lg">
              {translateStatus(order.status)}
            </span>
            
            {/* Кнопки для Перевозчика */}
            {isCarrier && (
              <div className="flex gap-2">
                {order.status === "CONFIRMED" && (
                  <button onClick={() => updateStatus("IN_TRANSIT")} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl font-bold">
                    Поїхав (В дорозі)
                  </button>
                )}
                {order.status === "IN_TRANSIT" && (
                  <button onClick={() => updateStatus("DELIVERED")} className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-xl font-bold">
                    Доставлено
                  </button>
                )}
              </div>
            )}

            {/* Кнопки для Заказчика */}
            {isCustomer && order.status === "DELIVERED" && (
              <button onClick={() => updateStatus("COMPLETED")} className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-xl font-bold">
                Підтвердити отримання (Завершити)
              </button>
            )}
          </div>

          {order.status === "COMPLETED" && (
            <p className="text-green-400 font-bold text-lg">✅ Замовлення успішно завершено!</p>
          )}
        </div>
      </div>
    </div>
  );
}