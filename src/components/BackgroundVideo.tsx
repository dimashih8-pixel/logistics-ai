"use client";
import { useEffect, useRef, useState } from "react";

type Props = {
  src: string;
  poster: string;
  // Отдельное вертикальное видео для телефона (необязательно)
  mobileSrc?: string;
  mobilePoster?: string;
  className?: string;
};

// Фоновое видео, которое запускается на iPhone.
// iOS разрешает автозапуск только для беззвучного видео с playsInline.
// В режиме энергосбережения iOS блокирует автозапуск полностью:
// тогда вместо кнопки ▶️ показывается постер (первый кадр).
export default function BackgroundVideo({ src, poster, mobileSrc, mobilePoster, className = "" }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  // Выбираем видео по ширине экрана уже в браузере, чтобы телефон
  // не качал горизонтальное видео (на узком экране от него виден
  // только серый кусок крыши — выглядит как пустой фон).
  const [media, setMedia] = useState<{ src: string; poster: string } | null>(
    mobileSrc ? null : { src, poster }
  );

  useEffect(() => {
    if (!mobileSrc) return;
    const isMobile = window.matchMedia("(max-width: 767px)").matches;
    setMedia(isMobile ? { src: mobileSrc, poster: mobilePoster || poster } : { src, poster });
  }, [src, poster, mobileSrc, mobilePoster]);

  useEffect(() => {
    const v = ref.current;
    if (!v || !media) return;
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
    v.load();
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
  }, [media]);

  if (!media) return <div className={className} aria-hidden="true" />;

  return (
    <video
      ref={ref}
      autoPlay
      muted
      loop
      playsInline
      preload="auto"
      key={media.src}
      src={media.src}
      poster={media.poster}
      disablePictureInPicture
      disableRemotePlayback
      controls={false}
      aria-hidden="true"
      tabIndex={-1}
      className={`bg-video pointer-events-none ${className}`}
    />
  );
}
