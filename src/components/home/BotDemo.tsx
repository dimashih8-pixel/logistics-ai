"use client";
import { useEffect, useRef, useState } from "react";

// Як вантаж приходить водію в Telegram — повідомлення бота "приїжджає", коли блок з'являється на екрані
export function BotDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { threshold: 0.35 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const cls = (extra = "") => `bot-arrive ${inView ? "is-in" : ""} ${extra}`;

  return (
    <div ref={ref} className="w-full max-w-sm mx-auto rounded-[2rem] border border-white/10 bg-[#17212b] shadow-2xl shadow-black/60 overflow-hidden">
      {/* Шапка чату */}
      <div className="flex items-center gap-3 px-4 py-3 bg-[#1f2c3a] border-b border-black/30">
        <img src="/icon.png" alt="" className="w-9 h-9 rounded-full object-cover" />
        <div>
          <p className="text-white text-sm font-bold leading-tight">LOGISTICS AI</p>
          <p className="text-sky-300/80 text-xs">бот</p>
        </div>
      </div>

      <div className="p-3 space-y-2 min-h-[330px] bg-[#0e1621]">
        {/* Водій пише */}
        <div className={cls("flex justify-end")}>
          <div className="max-w-[80%] rounded-2xl rounded-br-md bg-[#2b5278] px-3 py-2 text-[13px] text-white">
            я в Полтаві, тент 20 т, вільний завтра
          </div>
        </div>

        {/* Бот відповідає вантажем */}
        <div className={cls("delay-1 flex justify-start")}>
          <div className="max-w-[88%] rounded-2xl rounded-bl-md bg-[#182533] px-3 py-2 text-[13px] text-white leading-relaxed">
            <p className="font-bold">🚚 Новий вантаж для вас</p>
            <p className="font-bold">Полтава → Київ · 343 км</p>
            <p className="text-white/80">📦 Будматеріали на палетах</p>
            <p className="text-white/80">⚖️ 18 т · Тент · 📅 завтра</p>
            <p className="font-bold text-marking">💰 16 500 грн</p>
            <p className="text-white/60">📍 До завантаження ≈ 4 км</p>
          </div>
        </div>
        <div className={cls("delay-1 space-y-1.5 max-w-[88%]")}>
          <div className="rounded-lg bg-[#2b5278]/70 py-2 text-center text-[13px] text-white font-semibold">✅ Взяти за 16 500 грн</div>
          <div className="rounded-lg bg-[#2b5278]/40 py-2 text-center text-[13px] text-white/90">🔗 Відкрити / своя ціна</div>
        </div>

        {/* Підтвердження */}
        <div className={cls("delay-2 flex justify-center pt-1")}>
          <div className="rounded-full bg-black/40 px-3 py-1 text-[12px] text-white/90">Пропозицію надіслано замовнику ✅</div>
        </div>
      </div>
    </div>
  );
}
