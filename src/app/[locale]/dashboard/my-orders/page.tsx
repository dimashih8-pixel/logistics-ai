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

export default function MyOrdersPage() {
  const { data: session } = useSession();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (session?.user?.id) {
      fetch(`/api/orders?userId=${session.user.id}`)
        .then((res) => res.json())
        .then((data) => {
          if (Array.isArray(data)) setOrders(data);
          setLoading(false);
        });
    }
  }, [session]);

  return (
    <div className="min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-6xl mx-auto">
        <h1 className="text-4xl font-bold text-white mb-8">Мої замовлення</h1>

        {loading ? (
          <p className="text-zinc-400">Завантаження...</p>
        ) : orders.length === 0 ? (
          <p className="text-zinc-400">У вас поки немає активних замовлень.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {orders.map((order) => (
              <Link 
                key={order.id} 
                href={`/uk/dashboard/my-orders/${order.id}`}
                className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex flex-col hover:border-blue-500 transition-all group"
              >
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <h3 className="text-2xl font-bold text-white group-hover:text-blue-400 transition-colors">
                      {order.cargo.fromCity} → {order.cargo.toCity}
                    </h3>
                    <p className="text-zinc-400 text-sm mt-1">{order.cargo.title}</p>
                  </div>
                  <span className="px-3 py-1 bg-blue-600/20 text-blue-400 rounded-full text-sm font-bold">
                    {order.finalPrice} грн
                  </span>
                </div>
                <div className="mt-auto pt-4 border-t border-zinc-800 text-sm text-zinc-300 space-y-2">
                  <p>Статус: <span className="font-bold text-yellow-400">{translateStatus(order.status)}</span></p>
                  <p>Замовник: <span className="font-bold text-white">{order.customer?.name}</span></p>
                  <p>Перевізник: <span className="font-bold text-white">{order.carrier?.name}</span></p>
                  <p className="mt-2 text-blue-400 text-xs">Натисніть, щоб переглянути деталі →</p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}