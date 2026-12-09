"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import BackgroundVideo from "../../components/BackgroundVideo";
import { bodyTypeLabel, tons } from "../../lib/labels";
import { useSession } from "next-auth/react";
import { RiskBadge } from "../../components/RiskBadge";
import { BotDemo } from "../../components/home/BotDemo";

export default function Home() {
  const { data: session } = useSession();
  const [cargos, setCargos] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<{ cargos: number; carriersOnline: number; trips: number } | null>(null);

  useEffect(() => {
    fetch("/api/cargos")
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) setCargos(data);
        setLoading(false);
      });
    fetch("/api/stats").then((r) => r.json()).then(setStats).catch(() => {});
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
          <h1 className="font-display text-4xl sm:text-6xl md:text-8xl font-black mb-4 md:mb-6 tracking-tight [text-shadow:0_4px_16px_rgba(0,0,0,0.8)]">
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
            Як це працює
          </Link>
        </div>

        {/* Лічильники — лише коли є що показати */}
        {stats && stats.cargos >= 5 && (
          <div className="max-w-4xl mx-auto mb-10 grid grid-cols-3 gap-2 text-center">
            {[
              [stats.cargos, "вантажів на біржі"],
              [stats.carriersOnline, "перевізників онлайн"],
              [stats.trips, "рейсів виконано"],
            ].map(([n, label]) => (
              <div key={label as string} className="rounded-2xl bg-black/40 backdrop-blur border border-white/10 py-4">
                <p className="font-display text-2xl md:text-4xl font-bold text-marking">{Number(n).toLocaleString("uk-UA")}</p>
                <p className="text-xs md:text-sm text-white/70 mt-1">{label}</p>
              </div>
            ))}
          </div>
        )}

        {/* Останні вантажі: маршрут як дорога з розміткою */}
        <div className="max-w-4xl mx-auto">
          <div className="flex justify-between items-end gap-3 mb-4 md:mb-6">
            <h2 className="text-xl md:text-3xl font-bold [text-shadow:0_2px_10px_rgba(0,0,0,0.8)]">Останні вантажі на біржі</h2>
            <Link href="/uk/search" className="text-marking hover:underline text-sm md:text-base whitespace-nowrap font-semibold">Усі вантажі</Link>
          </div>

          {loading ? (
            <p className="text-center text-zinc-400">Завантаження...</p>
          ) : cargos.length === 0 ? (
            <div className="rounded-2xl bg-zinc-900/90 border border-zinc-800 p-6 text-center">
              <p className="text-zinc-300">Зараз вільних вантажів немає.</p>
              <Link href="/uk/register" className="inline-block mt-3 text-marking font-semibold hover:underline">Розмістіть перший — водії поруч отримають його одразу</Link>
            </div>
          ) : (
            <div className="space-y-3 md:space-y-4">
              {cargos.slice(0, 5).map((cargo) => (
                <Link
                  key={cargo.id}
                  href={session ? "/uk/dashboard/search-cargo" : "/uk/login"}
                  className="block bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 md:p-6 hover:border-marking/60 transition-colors"
                >
                  <div className="flex items-center gap-3 md:gap-4">
                    <span className="font-display font-bold text-base md:text-2xl text-white shrink-0">{cargo.fromCity}</span>
                    <span className="flex-1 flex items-center gap-1.5 min-w-[40px]">
                      <span className="w-2.5 h-2.5 rounded-full bg-marking shrink-0" />
                      <span className="road-dash flex-1" />
                      <span className="w-2.5 h-2.5 rounded-full border-2 border-marking shrink-0" />
                    </span>
                    <span className="font-display font-bold text-base md:text-2xl text-white shrink-0">{cargo.toCity}</span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
                    <div className="text-sm text-zinc-400">
                      <p className="text-zinc-200">{cargo.title} <RiskBadge on={cargo.riskZone} /></p>
                      <p className="mt-0.5">
                        {tons(cargo.weightKg)}, {bodyTypeLabel(cargo.bodyType).toLowerCase()}
                        {cargo.distanceKm ? `, ${cargo.distanceKm} км` : ""}
                      </p>
                    </div>
                    <p className={`font-display text-lg md:text-2xl font-bold ${session ? "text-marking" : "text-zinc-400 text-base md:text-lg"}`}>
                      {session ? (cargo.priceOffered ? `${Number(cargo.priceOffered).toLocaleString("uk-UA")} грн` : "Договірна") : "Ціна після входу"}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Головне — як вантаж приходить водію */}
        <section className="max-w-5xl mx-auto mt-20 md:mt-28 grid md:grid-cols-2 gap-10 md:gap-14 items-center">
          <div className="order-2 md:order-1">
            <BotDemo />
            <p className="text-center text-xs text-white/50 mt-3">Так виглядає вантаж у боті (приклад)</p>
          </div>
          <div className="order-1 md:order-2">
            <h2 className="text-2xl md:text-4xl font-bold leading-tight [text-shadow:0_2px_10px_rgba(0,0,0,0.8)]">
              Водію не треба сидіти на біржі
            </h2>
            <p className="mt-4 text-white/85 text-base md:text-lg leading-relaxed max-w-md [text-shadow:0_2px_8px_rgba(0,0,0,0.9)]">
              Напишіть боту або скажіть голосом, де ви і яка машина. Вантажі поруч приходять у Telegram, а взяти рейс можна однією кнопкою.
            </p>
            <a
              href="https://t.me/logistics_ai_ua_bot"
              className="inline-flex mt-6 px-6 py-3 rounded-xl bg-sky-500 hover:bg-sky-600 font-bold transition"
            >
              Відкрити бота в Telegram
            </a>
          </div>
        </section>

        {/* Шлях рейсу — справжня послідовність, тому з номерами-зупинками */}
        <section className="max-w-5xl mx-auto mt-20 md:mt-28">
          <h2 className="text-2xl md:text-4xl font-bold mb-8 md:mb-10 [text-shadow:0_2px_10px_rgba(0,0,0,0.8)]">Від заявки до розвантаження</h2>
          <ol className="relative grid gap-6 md:grid-cols-4 md:gap-4">
            <span aria-hidden className="hidden md:block absolute left-6 right-6 top-6 road-dash opacity-70" />
            <span aria-hidden className="md:hidden absolute top-6 bottom-6 left-[22px] road-dash-v opacity-70" />
            {[
              ["Заявка", "Замовник описує вантаж своїми словами — ШІ заповнює форму і підказує ринкову ціну."],
              ["Підбір", "Диспетчер надсилає вантаж водіям з підходящими машинами поруч, спершу найближчим."],
              ["Рейс", "Водій відмічає етапи кнопками в Telegram, замовник бачить кожен крок одразу."],
              ["Назад не порожнім", "Щойно машину розвантажено, бот пропонує вантажі з того ж міста."],
            ].map(([title, text], i) => (
              <li key={title} className="relative flex md:block gap-4">
                <span className="relative z-10 shrink-0 w-12 h-12 rounded-full bg-marking text-black font-display font-bold text-lg flex items-center justify-center shadow-lg shadow-black/50">
                  {i + 1}
                </span>
                <div className="md:mt-4 rounded-2xl bg-black/55 backdrop-blur border border-white/10 p-4">
                  <h3 className="font-bold text-lg">{title}</h3>
                  <p className="text-sm text-white/75 mt-1 leading-relaxed">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Заклик */}
        <section className="max-w-3xl mx-auto mt-20 md:mt-28 text-center">
          <h2 className="text-2xl md:text-4xl font-bold [text-shadow:0_2px_10px_rgba(0,0,0,0.8)]">Перший рейс — сьогодні</h2>
          <p className="mt-3 text-white/80">Реєстрація займає хвилину, користування поки безкоштовне.</p>
          <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
            <Link href="/uk/register" className="px-7 py-4 rounded-xl bg-blue-600 hover:bg-blue-700 font-bold text-lg transition">Я замовник</Link>
            <Link href="/uk/register" className="px-7 py-4 rounded-xl bg-marking hover:bg-marking-soft text-black font-bold text-lg transition">Я водій</Link>
          </div>
        </section>
      </div>
    </main>
  );
}