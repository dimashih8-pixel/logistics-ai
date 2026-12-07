"use client";
import { useEffect, useRef } from "react";

type Props = {
  src: string;
  poster: string;
  className?: string;
};

// Фоновое видео, которое запускается на iPhone.
// iOS разрешает автозапуск только для беззвучного видео с playsInline.
// В режиме энергосбережения iOS блокирует автозапуск полностью:
// тогда вместо кнопки ▶️ показывается постер (первый кадр).
export default function BackgroundVideo({ src, poster, className = "" }: Props) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    // React не всегда выставляет атрибут muted в HTML — ставим вручную
    v.muted = true;
    v.defaultMuted = true;
    v.setAttribute("muted", "");
    v.setAttribute("playsinline", "");
    v.setAttribute("webkit-playsinline", "");

    const tryPlay = () => {
      v.play().catch(() => {
        /* автозапуск запрещён — остаётся постер */
      });
    };
    tryPlay();

    // Если автозапуск не прошёл, запускаем при первом касании экрана
    const onTouch = () => {
      if (v.paused) tryPlay();
    };
    document.addEventListener("touchstart", onTouch, { once: true, passive: true });
    // Возобновляем, когда пользователь вернулся на вкладку
    const onVisible = () => {
      if (document.visibilityState === "visible" && v.paused) tryPlay();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      document.removeEventListener("touchstart", onTouch);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return (
    <video
      ref={ref}
      autoPlay
      muted
      loop
      playsInline
      preload="auto"
      poster={poster}
      disablePictureInPicture
      disableRemotePlayback
      controls={false}
      aria-hidden="true"
      tabIndex={-1}
      className={`bg-video pointer-events-none ${className}`}
    >
      <source src={src} type="video/mp4" />
    </video>
  );
}
