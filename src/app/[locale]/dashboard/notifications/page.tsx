"use client";
import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { tons } from "../../../../lib/labels";

export default function NotificationsPage() {
  const { data: session } = useSession();
  const [notifications, setNotifications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Звук тут не граємо: ним керує Navbar — один раз на кожне нове сповіщення
  useEffect(() => {
    if (!session?.user?.id) return;
    const fetchNotifications = () => {
      fetch("/api/notifications")
        .then((res) => res.json())
        .then((data) => {
          if (Array.isArray(data)) setNotifications(data);
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    };

    fetchNotifications();
    const interval = setInterval(fetchNotifications, 15000);
    return () => clearInterval(interval);
  }, [session?.user?.id]);

  return (
    <div className="min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-4xl font-bold text-white">Мої сповіщення</h1>
          <Link href="/uk/dashboard" className="text-zinc-400 hover:text-white transition">← Назад</Link>
        </div>

        {loading ? (
          <p className="text-zinc-400">Завантаження...</p>
        ) : notifications.length === 0 ? (
          <div className="text-zinc-400 space-y-2">
            <p>Нових сповіщень немає.</p>
            {session?.user?.role === "CARRIER" && (
              <p className="text-sm text-zinc-500">
                AI-диспетчер надсилає вантажі, які підходять вашим вільним машинам: той самий тип кузова, вантажопідйомності
                вистачає, і машина в радіусі пошуку вантажу. Для цього ви маєте бути «онлайн», а в машин — вказане місто або увімкнена геолокація.
                Перевірте «Мій автопарк».
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {notifications.map((notif) => {
              const isSelected = notif.type === "SELECTED";
              const isOffer = notif.type === "OFFER";
              const href = isSelected
                ? `/uk/dashboard/my-orders/${notif.orderId}`
                : isOffer
                ? `/uk/dashboard/my-cargos/${notif.cargo.id}`
                : `/uk/dashboard/search-cargo`;
              return (
              <div key={notif.id} className={`bg-zinc-900 border rounded-2xl p-6 flex flex-col sm:flex-row justify-between sm:items-center gap-4 hover:border-blue-500 transition-all ${isSelected ? "border-green-500" : "border-zinc-800"}`}>
                <div>
                  {isSelected && <p className="text-green-400 text-sm font-bold mb-1">🎉 Вас обрали перевізником — підтвердіть або відмовтеся</p>}
                  {isOffer && <p className="text-blue-400 text-sm font-bold mb-1">Нова пропозиція: {notif.price} грн</p>}
                  {!isSelected && !isOffer && <p className="text-zinc-400 text-sm font-bold mb-1">AI-диспетчер: підходящий вантаж</p>}
                  <h3 className="text-xl font-bold text-white">
                    {notif.cargo.fromCity} → {notif.cargo.toCity}
                  </h3>
                  <p className="text-zinc-400 text-sm mt-1">{notif.cargo.title} · {tons(notif.cargo.weightKg)}</p>
                  {notif.type === "CARGO" && (
                    <p className="text-blue-300 text-sm mt-1">
                      {notif.distanceKm != null
                        ? `📍 Ваша машина за ${notif.distanceIsRoad ? "" : "≈ "}${notif.distanceKm} км від завантаження${notif.distanceIsRoad ? "" : " (по прямій)"}`
                        : "📍 Відстань невідома — вкажіть місто машини в «Мій автопарк»"}
                      {notif.etaHours != null ? ` · ≈ ${notif.etaHours} год їзди` : ""}
                    </p>
                  )}
                  <p className="text-zinc-500 text-xs mt-2">
                    Отримано: {new Date(notif.createdAt).toLocaleString('uk-UA')}
                  </p>
                </div>
                <Link 
                  href={href} 
                  className={`${isSelected ? "bg-green-600 hover:bg-green-700" : "bg-blue-600 hover:bg-blue-700"} text-white font-bold px-6 py-2 rounded-xl transition text-center`}
                >
                  {isSelected ? "Відповісти" : "Переглянути"}
                </Link>
              </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}