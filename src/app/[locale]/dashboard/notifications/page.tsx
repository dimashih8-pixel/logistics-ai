"use client";
import { useState, useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";

export default function NotificationsPage() {
  const { data: session } = useSession();
  const [notifications, setNotifications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    audioRef.current = new Audio("/notification.mp3");

    if (session?.user?.id) {
      const fetchNotifications = () => {
        fetch(`/api/notifications?userId=${session.user.id}`)
          .then((res) => res.json())
          .then((data) => {
            if (Array.isArray(data)) {
              if (data.length > notifications.length) {
                audioRef.current?.play().catch(() => {});
              }
              setNotifications(data);
            }
            setLoading(false);
          });
      };

      fetchNotifications();
      const interval = setInterval(fetchNotifications, 15000);
      return () => clearInterval(interval);
    }
  }, [session, notifications.length]);

  return (
    <div className="min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-4xl font-bold text-white">Мої уведомлення</h1>
          <Link href="/uk/dashboard" className="text-zinc-400 hover:text-white transition">← Назад</Link>
        </div>

        {loading ? (
          <p className="text-zinc-400">Завантаження...</p>
        ) : notifications.length === 0 ? (
          <p className="text-zinc-400">Нових уведомлень немає.</p>
        ) : (
          <div className="space-y-4">
            {notifications.map((notif) => (
              <div key={notif.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex justify-between items-center hover:border-blue-500 transition-all">
                <div>
                  <h3 className="text-xl font-bold text-white">
                    {notif.cargo.fromCity} → {notif.cargo.toCity}
                  </h3>
                  <p className="text-zinc-400 text-sm mt-1">{notif.cargo.title}</p>
                  <p className="text-zinc-500 text-xs mt-2">
                    Отримано: {new Date(notif.createdAt).toLocaleString('uk-UA')}
                  </p>
                </div>
                <Link 
                  href={`/uk/dashboard/search-cargo`} 
                  className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-2 rounded-xl transition"
                >
                  Переглянути
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}