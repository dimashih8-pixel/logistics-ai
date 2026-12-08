"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import BackgroundVideo from "../../components/BackgroundVideo";
import { bodyTypeLabel, tons } from "../../lib/labels";
import { useSession } from "next-auth/react";
import { RiskBadge } from "../../components/RiskBadge";

export default function Home() {
  const { data: session } = useSession();
  const [cargos, setCargos] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/cargos")
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) setCargos(data);
        setLoading(false);
      });
  }, []);

  return (
    <main className="relative min-h-screen bg-zinc-950 text-white">
      {/* Видео на фоне всей страницы: закреплено, поэтому снизу не остаётся пустой чёрной полосы */}
      <div className="fixed top-0 left-0 w-full h-screen h-[100lvh] overflow-hidden z-0">
        <BackgroundVideo src="/hero.mp4" poster="/hero-poster.jpg" mobileSrc="/truck-video.mp4" mobilePoster="/truck-poster.jpg" className="w-full h-full object-cover opacity-90 md:opacity-70" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/30 to-black/60"></div>
      </div>

      {/* Контент */}
      <div className="relative z-10 pt-24 md:pt-32 px-4 pb-16 md:pb-20">
        <div className="max-w-6xl mx-auto text-center mb-10 md:mb-16">
          <h1 className="text-4xl sm:text-6xl md:text-8xl font-black mb-4 md:mb-6 tracking-tight [text-shadow:0_4px_16px_rgba(0,0,0,0.8)]">
            LOGISTICS <span className="text-blue-500">AI</span>
          </h1>
          <p className="text-base sm:text-xl md:text-2xl text-gray-100 mb-8 md:mb-10 max-w-2xl mx-auto [text-shadow:0_2px_8px_rgba(0,0,0,0.9)]">
            Перша українська логістична біржа, яка працює на водія.
            Жодних гонок та чергувань — система сама надсилає замовлення.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 md:gap-4 justify-center">
            <Link href="/uk/register" className="px-6 py-3 md:px-8 md:py-4 bg-blue-600 hover:bg-blue-700 text-white font-bold text-base md:text-lg rounded-xl transition shadow-lg">
              Розмістити вантаж
            </Link>
            <Link href="/uk/search" className="px-6 py-3 md:px-8 md:py-4 bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/30 text-white font-bold text-base md:text-lg rounded-xl transition">
              Знайти вантаж
            </Link>
          </div>
          <Link href="/uk/how-it-works" className="inline-block mt-5 text-gray-100 underline underline-offset-4 decoration-white/40 hover:decoration-white [text-shadow:0_2px_8px_rgba(0,0,0,0.9)]">
            Як це працює? →
          </Link>
        </div>

        {/* Список доступных грузов (Демо-режим) */}
        <div className="max-w-4xl mx-auto">
          <div className="flex justify-between items-center gap-3 mb-4 md:mb-6">
            <h2 className="text-xl md:text-3xl font-bold">Останні вантажі на біржі</h2>
            <Link href="/uk/search" className="text-blue-400 hover:underline text-sm md:text-base whitespace-nowrap">Дивитись всі →</Link>
          </div>

          {loading ? (
            <p className="text-center text-zinc-400">Завантаження...</p>
          ) : (
            <div className="space-y-3 md:space-y-4">
              {cargos.slice(0, 5).map((cargo) => (
                <div key={cargo.id} className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 md:p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-2 md:gap-4 hover:border-zinc-600 transition-all">
                  <div>
                    <h3 className="text-lg md:text-2xl font-bold text-white">{cargo.fromCity} → {cargo.toCity} <RiskBadge on={cargo.riskZone} /></h3>
                    <p className="text-sm md:text-base text-zinc-400">{cargo.title}</p>
                    <p className="text-sm text-zinc-500 mt-1">⚖️ {tons(cargo.weightKg)} | 🚚 {bodyTypeLabel(cargo.bodyType)}</p>
                  </div>
                  <div className="md:text-right">
                    <p className="text-lg md:text-xl font-bold text-green-400">
                      {session ? (cargo.priceOffered ? `${cargo.priceOffered} грн` : "Договірна") : "Ціна прихована"}
                    </p>
                    {session ? (
                      <Link href={`/uk/dashboard/search-cargo`} className="text-blue-400 text-sm hover:underline">Запропонувати ціну →</Link>
                    ) : (
                      <Link href="/uk/login" className="text-blue-400 text-sm hover:underline">Увійдіть, щоб побачити деталі →</Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}