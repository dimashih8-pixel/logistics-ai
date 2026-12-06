"use client";
import { useSession, signOut } from "next-auth/react";
import Link from "next/link";
import { useState, useEffect } from "react";
import { Bell } from "lucide-react";

export function Navbar() {
  const { data: session } = useSession();
  const [notifCount, setNotifCount] = useState(0);

   useEffect(() => {
    if (session?.user?.id) {
      const fetchCount = () => {
        fetch("/api/notifications")
          .then((res) => res.json())
          .then((data) => {
            // API возвращает массив уведомлений — считаем его длину
            if (!Array.isArray(data)) return;
            const count = data.length;
            // Если количество уведомлений УВЕЛИЧИЛОСЬ, играем звук колокольчика
            if (count > notifCount) {
              const bellSound = new Audio("/bell.mp3");
              bellSound.play().catch(() => {});
            }
            setNotifCount(count);
          })
          .catch(() => {});
      };

      fetchCount();
      const interval = setInterval(fetchCount, 10000); // Проверяем каждые 10 секунд
      return () => clearInterval(interval);
    }
  }, [session, notifCount]); // <--- Важно: добавили notifCount, чтобы эффект видел изменение

  return (
    <nav className="absolute top-0 w-full z-50 flex justify-between items-center p-6 bg-gradient-to-b from-black/80 to-transparent text-white">
      <div className="text-2xl font-black">
        <Link href="/uk">
          LOGISTICS <span className="text-blue-500">AI</span>
        </Link>
      </div>
      
      <div className="flex items-center gap-6">
        {session ? (
          <>
            {/* Колокольчик с уведомлениями */}
            <Link href="/uk/dashboard/notifications" className="relative hover:text-blue-400 transition">
              <Bell size={24} />
              {notifCount > 0 && (
                <span className="absolute -top-2 -right-2 bg-red-500 text-white text-xs font-bold w-5 h-5 flex items-center justify-center rounded-full animate-pulse">
                  {notifCount}
                </span>
              )}
            </Link>

            <Link href="/uk/dashboard" className="text-sm text-gray-300 hover:text-white transition flex items-center">
              Ви увійшли як: <span className="font-bold text-white ml-1">{session.user?.name}</span> 
              <span className="ml-2 px-2 py-1 bg-blue-600 rounded text-xs">
                {session.user?.role === "CUSTOMER" ? "Замовник" : "Перевізник"}
              </span>
            </Link>
            
            <button 
              onClick={() => signOut({ callbackUrl: '/uk' })}
              className="px-4 py-2 bg-red-500/20 text-red-400 border border-red-500/50 rounded-lg hover:bg-red-500/40 transition"
            >
              Вийти
            </button>
          </>
        ) : (
          <>
            <Link href="/uk/login" className="hover:text-blue-400 transition">
              Увійти
            </Link>
            <Link href="/uk/register" className="px-4 py-2 bg-blue-600 rounded-lg hover:bg-blue-700 transition">
              Реєстрація
            </Link>
          </>
        )}
      </div>
    </nav>
  );
}