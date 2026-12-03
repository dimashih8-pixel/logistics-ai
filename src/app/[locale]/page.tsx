import Link from "next/link";

export default function Home() {
  return (
    <main className="relative min-h-screen w-full flex items-center justify-center overflow-hidden">
      
      {/* Фоновое видео */}
      <video 
        autoPlay 
        loop 
        muted 
        playsInline 
        className="absolute inset-0 w-full h-full object-cover z-0"
      >
        <source src="/hero.mp4" type="video/mp4" />
      </video>

      {/* Затемнение поверх видео, чтобы текст читался */}
      <div className="absolute inset-0 bg-black/60 z-10"></div>

      {/* Контент поверх видео */}
      <div className="relative z-20 text-center px-4 max-w-4xl mx-auto mt-20">
        <h1 className="text-6xl md:text-8xl font-black text-white mb-6 tracking-tight drop-shadow-2xl">
          LOGISTICS <span className="text-blue-500">AI</span>
        </h1>
        <p className="text-xl md:text-2xl text-gray-200 mb-10 font-medium drop-shadow-lg max-w-2xl mx-auto">
          Перша українська логістична біржа, яка працює на водія. 
          Жодних гонок та чергувань — система сама надсилає замовлення.
        </p>
        
        <div className="flex flex-col sm:flex-row gap-4 justify-center">
          <Link 
            href="/uk/register" 
            className="px-8 py-4 bg-blue-600 hover:bg-blue-700 text-white font-bold text-lg rounded-xl transition-all shadow-[0_0_20px_rgba(37,99,235,0.4)] hover:shadow-[0_0_30px_rgba(37,99,235,0.7)] inline-block"
          >
            Розмістити вантаж
          </Link>
          
          <Link 
            href="/uk/login" 
            className="px-8 py-4 bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/30 text-white font-bold text-lg rounded-xl transition-all inline-block"
          >
            Знайти вантаж
          </Link>
        </div>
      </div>

    </main>
  );
}