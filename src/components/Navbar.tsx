"use client";
import { useSession, signOut } from "next-auth/react";
import Link from "next/link";
import { useState, useEffect } from "react";
import { Bell } from "lucide-react";
import { GpsTracker } from "./GpsTracker";

export function Navbar() {
  const { data: session } = useSession();
  const [notifCount, setNotifCount] = useState(0);
  const userId = session?.user?.id;

  // Звуки сповіщень:
  //  - гудок машини (/notification.mp3) — перевізнику, коли його напряму обрали на замовлення;
  //  - дзвіночок (/bell.mp3) — на будь-яке інше нове сповіщення.
  // Кожне сповіщення звучить лише один раз: вже "почуті" id зберігаємо в localStorage,
  // тому повторний вхід на сторінку чи оновлення не вмикає звук знову.
  useEffect(() => {
    if (!userId) return;
    const storageKey = `heard-notifications:${userId}`;

    const loadHeard = (): Set<string> | null => {
      try {
        const raw = localStorage.getItem(storageKey);
        return raw ? new Set(JSON.parse(raw)) : null;
      } catch {
        return null;
      }
    };
    const saveHeard = (set: Set<string>) => {
      try {
        // Зберігаємо лише останні 500, щоб не розростався
        localStorage.setItem(storageKey, JSON.stringify([...set].slice(-500)));
      } catch {}
    };

    let stopped = false;
    const check = async () => {
      const res = await fetch("/api/notifications").catch(() => null);
      if (!res || !res.ok || stopped) return;
      const data = await res.json().catch(() => null);
      if (!Array.isArray(data)) return;

      setNotifCount(data.length);

      const keyOf = (n: any) => `${n.type ?? "N"}:${n.id}`;
      const heard = loadHeard();
      if (heard === null) {
        // Перший запуск у цьому браузері: старі сповіщення вважаємо почутими, без звуку
        saveHeard(new Set(data.map(keyOf)));
        return;
      }

      const fresh = data.filter((n: any) => !heard.has(keyOf(n)));
      if (fresh.length === 0) return;

      const directOrder = fresh.some((n: any) => n.type === "SELECTED");
      new Audio(directOrder ? "/notification.mp3" : "/bell.mp3").play().catch(() => {});

      fresh.forEach((n: any) => heard.add(keyOf(n)));
      saveHeard(heard);
    };

    check();
    const interval = setInterval(check, 10000);
    return () => {
      stopped = true;
      clearInterval(interval);
    };
  }, [userId]);

  return (
    <nav className="absolute top-0 w-full z-50 flex justify-between items-center gap-3 px-4 py-4 md:p-6 bg-gradient-to-b from-black/80 to-transparent text-white">
      <GpsTracker />
      <div className="text-lg md:text-2xl font-black whitespace-nowrap shrink-0">
        <Link href="/uk">
          LOGISTICS <span className="text-blue-500">AI</span>
        </Link>
      </div>
      
      <div className="flex items-center gap-3 md:gap-6 text-sm md:text-base min-w-0">
        {session ? (
          <>
            {/* Колокольчик с уведомлениями */}
            <Link href="/uk/dashboard/notifications" className="relative hover:text-blue-400 transition">
              <Bell size={22} />
              {notifCount > 0 && (
                <span className="absolute -top-2 -right-2 bg-red-500 text-white text-xs font-bold w-5 h-5 flex items-center justify-center rounded-full animate-pulse">
                  {notifCount}
                </span>
              )}
            </Link>

            {session.user?.role === "ADMIN" && (
              <Link href="/uk/admin" className="px-2 py-1 md:px-3 bg-purple-600 hover:bg-purple-700 rounded-lg text-xs md:text-sm font-bold transition whitespace-nowrap">Адмінка</Link>
            )}
            <Link href="/uk/dashboard" className="text-sm text-gray-300 hover:text-white transition flex items-center min-w-0">
              <span className="hidden md:inline mr-1">Ви увійшли як:</span>
              <span className="font-bold text-white truncate max-w-[90px] md:max-w-none">{session.user?.name}</span>
              <span className="hidden md:inline ml-2 px-2 py-1 bg-blue-600 rounded text-xs">
                {session.user?.role === "CUSTOMER" ? "Замовник" : session.user?.role === "ADMIN" ? "Адміністратор" : "Перевізник"}
              </span>
            </Link>
            
            <Link href="/uk/dashboard/settings" title="Налаштування профілю" aria-label="Налаштування профілю" className="text-lg leading-none text-gray-300 hover:text-white transition">
              ⚙️
            </Link>
            <button 
              onClick={() => signOut({ callbackUrl: '/uk' })}
              className="px-3 py-1.5 md:px-4 md:py-2 text-sm md:text-base bg-red-500/20 text-red-400 border border-red-500/50 rounded-lg hover:bg-red-500/40 transition"
            >
              Вийти
            </button>
          </>
        ) : (
          <>
            <Link href="/uk/how-it-works" className="hidden sm:inline hover:text-blue-400 transition whitespace-nowrap">
              Як це працює
            </Link>
            <Link href="/uk/login" className="hover:text-blue-400 transition whitespace-nowrap">
              Увійти
            </Link>
            <Link href="/uk/register" className="px-3 py-1.5 md:px-4 md:py-2 bg-blue-600 rounded-lg hover:bg-blue-700 transition whitespace-nowrap">
              Реєстрація
            </Link>
          </>
        )}
      </div>
    </nav>
  );
}