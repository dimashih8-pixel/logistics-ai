"use client";
import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { GpsCard } from "../../../components/GpsCard";
import { TelegramCard } from "../../../components/TelegramCard";
import { VerificationCard } from "../../../components/VerificationCard";
import { MyStats } from "../../../components/MyStats";
import { InstallAppBar } from "../../../components/InstallApp";
import BackgroundVideo from "../../../components/BackgroundVideo";

export default function DashboardPage() {
  const { data: session, status } = useSession();
  const [isOnline, setIsOnline] = useState(false);

  // Загружаем статус из базы при входе
  useEffect(() => {
    if (session?.user?.id) {
      fetch("/api/status/get")
        .then((res) => res.json())
        .then((data) => setIsOnline(data.isOnline));
    }
  }, [session]);

  const toggleStatus = async () => {
    if (!session?.user?.id) return;
    const res = await fetch("/api/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isOnline: !isOnline }),
    });
    if (res.ok) {
      setIsOnline(!isOnline); // Меняем кнопку сразу
      // Онлайн/офлайн впливає на передачу геолокації
      window.dispatchEvent(new Event("gps-settings-changed"));
    }
  };

  if (status === "loading") return <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">Завантаження...</div>;
  if (status === "unauthenticated") return <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">Будь ласка, увійдіть в акаунт.</div>;

  const isCustomer = session?.user?.role === "CUSTOMER";

  if (session?.user?.role === "ADMIN") {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center gap-4">
        <p>Ви увійшли як адміністратор.</p>
        <Link href="/uk/admin" className="bg-purple-600 hover:bg-purple-700 px-6 py-3 rounded-xl font-bold">Відкрити адмінпанель</Link>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-6xl mx-auto">
        <div className="flex items-center gap-4 mb-8">
          <div>
            <h1 className="text-4xl font-bold text-white">
              Вітаємо, {session?.user?.name}!
            </h1>
            <Link href="/uk/dashboard/settings" className="inline-block mt-2 text-sm text-zinc-400 hover:text-white">
              ⚙️ Налаштування профілю
            </Link>
          </div>
          {!isCustomer && (
            <div className="flex flex-col items-start gap-2">
              <button 
                onClick={toggleStatus}
                className={`px-6 py-2 rounded-full font-bold transition-all ${isOnline ? 'bg-green-500 hover:bg-green-600 text-white' : 'bg-zinc-700 hover:bg-zinc-600 text-zinc-300'}`}
              >
                {isOnline ? "🟢 Я онлайн" : "⚪ Я офлайн"}
              </button>
              {isOnline && (
                <p className="text-xs text-green-400 animate-pulse">
                  Система шукає для вас вантажі...
                </p>
              )}
            </div>
          )}
        </div>
        <InstallAppBar />
        <MyStats />
        <TelegramCard isCustomer={isCustomer} />
        <VerificationCard />
        {!isCustomer && <GpsCard isOnline={isOnline} />}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {isCustomer ? (
            <>
              <Link 
                href="/uk/dashboard/create-cargo" 
                className="relative h-72 rounded-3xl overflow-hidden border border-zinc-800 hover:border-zinc-600 transition-all duration-500 block group shadow-2xl hover:-translate-y-1 bg-zinc-900 cursor-pointer"
              >
                <BackgroundVideo src="/card-create.mp4" poster="/card-create-poster.jpg" className="absolute inset-0 w-full h-full object-cover opacity-30 group-hover:opacity-70 transition-all duration-700 z-0 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-transparent z-10"></div>
                <div className="relative z-20 p-8 h-full flex flex-col justify-end">
                  <h2 className="text-3xl font-bold text-white mb-2 transition-colors group-hover:text-zinc-200">Створити вантаж</h2>
                  <p className="text-zinc-400">Розмістіть новий вантаж на біржі.</p>
                </div>
              </Link>
              
              <Link 
                href="/uk/dashboard/my-cargos"
                className="relative h-72 rounded-3xl overflow-hidden border border-zinc-800 hover:border-zinc-600 transition-all duration-500 block group shadow-2xl hover:-translate-y-1 bg-zinc-900"
              >
                <BackgroundVideo src="/card-cargos.mp4" poster="/card-cargos-poster.jpg" className="absolute inset-0 w-full h-full object-cover opacity-30 group-hover:opacity-70 transition-all duration-700 z-0 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-transparent z-10"></div>
                <div className="relative z-20 p-8 h-full flex flex-col justify-end">
                  <h2 className="text-3xl font-bold text-white mb-2 transition-colors group-hover:text-zinc-200">Мої вантажі</h2>
                  <p className="text-zinc-400">Перегляньте список ваших створених вантажів.</p>
                </div>
              </Link>

              <Link 
                href="/uk/dashboard/my-orders"
                className="relative h-72 rounded-3xl overflow-hidden border border-zinc-800 hover:border-zinc-600 transition-all duration-500 block group shadow-2xl hover:-translate-y-1 bg-zinc-900"
              >
                <BackgroundVideo src="/card-orders.mp4" poster="/card-orders-poster.jpg" className="absolute inset-0 w-full h-full object-cover opacity-30 group-hover:opacity-70 transition-all duration-700 z-0 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-transparent z-10"></div>
                <div className="relative z-20 p-8 h-full flex flex-col justify-end">
                  <h2 className="text-3xl font-bold text-white mb-2 transition-colors group-hover:text-zinc-200">Мої замовлення</h2>
                  <p className="text-zinc-400">Перегляньте ваші активні та завершені замовлення.</p>
                </div>
              </Link>
            </>
          ) : (
            <>
              <Link 
                href="/uk/dashboard/add-vehicle" 
                className="relative h-72 rounded-3xl overflow-hidden border border-zinc-800 hover:border-zinc-600 transition-all duration-500 block group shadow-2xl hover:-translate-y-1 bg-zinc-900"
              >
                <BackgroundVideo src="/truck-video.mp4" poster="/truck-poster.jpg" className="absolute inset-0 w-full h-full object-cover opacity-30 group-hover:opacity-70 transition-all duration-700 z-0 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-transparent z-10"></div>
                <div className="relative z-20 p-8 h-full flex flex-col justify-end">
                  <h2 className="text-3xl font-bold text-white mb-2 transition-colors group-hover:text-zinc-200">Додати машину</h2>
                  <p className="text-zinc-400">Додайте свій транспорт для пошуку вантажів.</p>
                </div>
              </Link>

              <Link 
                href="/uk/dashboard/search-cargo"
                className="relative h-72 rounded-3xl overflow-hidden border border-zinc-800 hover:border-zinc-600 transition-all duration-500 block group shadow-2xl hover:-translate-y-1 bg-zinc-900"
              >
                <BackgroundVideo src="/cargo-video.mp4" poster="/cargo-poster.jpg" className="absolute inset-0 w-full h-full object-cover opacity-30 group-hover:opacity-70 transition-all duration-700 z-0 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-transparent z-10"></div>
                <div className="relative z-20 p-8 h-full flex flex-col justify-end">
                  <h2 className="text-3xl font-bold text-white mb-2 transition-colors group-hover:text-zinc-200">Знайти вантаж</h2>
                  <p className="text-zinc-400">Перегляньте доступні вантажі.</p>
                </div>
              </Link>

              <Link 
                href="/uk/dashboard/my-offers"
                className="relative h-72 rounded-3xl overflow-hidden border border-zinc-800 hover:border-zinc-600 transition-all duration-500 block group shadow-2xl hover:-translate-y-1 bg-zinc-900"
              >
                <BackgroundVideo src="/card-offers.mp4" poster="/card-offers-poster.jpg" className="absolute inset-0 w-full h-full object-cover opacity-30 group-hover:opacity-70 transition-all duration-700 z-0 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-transparent z-10"></div>
                <div className="relative z-20 p-8 h-full flex flex-col justify-end">
                  <h2 className="text-3xl font-bold text-white mb-2 transition-colors group-hover:text-zinc-200">Мої пропозиції</h2>
                  <p className="text-zinc-400">Перегляньте статус ваших пропозицій.</p>
                </div>
              </Link>

              <Link 
                href="/uk/dashboard/my-vehicles"
                className="relative h-72 rounded-3xl overflow-hidden border border-zinc-800 hover:border-zinc-600 transition-all duration-500 block group shadow-2xl hover:-translate-y-1 bg-zinc-900"
              >
                <BackgroundVideo src="/card-fleet.mp4" poster="/card-fleet-poster.jpg" className="absolute inset-0 w-full h-full object-cover opacity-30 group-hover:opacity-70 transition-all duration-700 z-0 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/60 to-transparent z-10"></div>
                <div className="relative z-20 p-8 h-full flex flex-col justify-end">
                  <h2 className="text-3xl font-bold text-white mb-2 transition-colors group-hover:text-zinc-200">Мій автопарк</h2>
                  <p className="text-zinc-400">Перегляньте список ваших машин та їх статус.</p>
                </div>
              </Link>

              <Link 
                href="/uk/dashboard/my-orders"
                className="relative h-72 rounded-3xl overflow-hidden border border-zinc-800 hover:border-zinc-600 transition-all duration-500 block group shadow-2xl hover:-translate-y-1 bg-zinc-900"
              >
                <BackgroundVideo src="/card-orders.mp4" poster="/card-orders-poster.jpg" className="absolute inset-0 w-full h-full object-cover opacity-30 group-hover:opacity-70 transition-all duration-700 z-0 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-transparent z-10"></div>
                <div className="relative z-20 p-8 h-full flex flex-col justify-end">
                  <h2 className="text-3xl font-bold text-white mb-2 transition-colors group-hover:text-zinc-200">Мої замовлення</h2>
                  <p className="text-zinc-400">Перегляньте ваші активні та завершені замовлення.</p>
                </div>
              </Link>
            </>
          )}
        </div>

        <div className="flex flex-wrap gap-6 mt-8 text-sm">
          <Link href={`/uk/users/${session?.user?.id}`} className="text-blue-400 hover:underline">⭐ Мій профіль і відгуки</Link>
          <Link href="/uk/dashboard/complaints" className="text-zinc-400 hover:text-white hover:underline">Мої скарги</Link>
        </div>
      </div>
    </div>
  );
}
