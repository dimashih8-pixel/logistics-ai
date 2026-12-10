import Link from "next/link";

export default function NotFound() {
  return (
    <main className="min-h-screen bg-zinc-950 text-white pt-28 px-4 pb-16 flex items-center">
      <div className="max-w-xl mx-auto text-center">
        {/* Дорога, що обривається, — жовта розмітка */}
        <div className="flex items-center justify-center gap-2 mb-8" aria-hidden>
          <span className="w-3 h-3 rounded-full bg-marking" />
          <span className="road-dash w-40" />
          <span className="font-display text-5xl md:text-7xl font-black text-marking">404</span>
        </div>
        <h1 className="text-2xl md:text-4xl font-bold">Тут дорога закінчується</h1>
        <p className="text-zinc-400 mt-4">
          Такої сторінки немає: можливо, посилання застаріло або вантаж уже видалено.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center mt-8">
          <Link href="/uk" className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 font-bold">На головну</Link>
          <Link href="/uk/search" className="px-6 py-3 rounded-xl border border-zinc-700 hover:bg-zinc-900 font-bold">Знайти вантаж</Link>
        </div>
      </div>
    </main>
  );
}
