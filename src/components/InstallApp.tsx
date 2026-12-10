"use client";
import { useEffect, useState } from "react";

// Реєстрація сервіс-воркера (сторінка «Немає зв'язку») — один раз на сайті
export function ServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}

const DISMISS_KEY = "installAppDismissed";

function useInstall() {
  const [prompt, setPrompt] = useState<any>(null);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);
  const [mobile, setMobile] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone;
    setInstalled(Boolean(standalone));
    const ua = navigator.userAgent;
    setIos(/iPhone|iPad|iPod/.test(ua));
    setMobile(/Android|iPhone|iPad|iPod/.test(ua));
    const onPrompt = (e: any) => {
      e.preventDefault();
      setPrompt(e);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = async () => {
    if (!prompt) return false;
    prompt.prompt();
    const r = await prompt.userChoice.catch(() => null);
    if (r?.outcome === "accepted") setInstalled(true);
    setPrompt(null);
    return true;
  };
  return { prompt, installed, ios, mobile, install };
}

/** Тиха строка в кабінеті: лише на телефоні, з хрестиком «більше не показувати» */
export function InstallAppBar() {
  const { prompt, installed, ios, mobile, install } = useInstall();
  const [hidden, setHidden] = useState(true);
  const [showIosHelp, setShowIosHelp] = useState(false);

  useEffect(() => {
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === "1";
    } catch {}
    setHidden(dismissed);
  }, []);

  if (hidden || installed || !mobile || (!prompt && !ios)) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {}
    setHidden(true);
  };

  return (
    <div className="mb-6 rounded-2xl border border-zinc-800 bg-zinc-900/70 px-4 py-3 text-sm">
      <div className="flex items-center gap-3">
        <img src="/icon-192.png" alt="" className="w-9 h-9 rounded-xl object-cover" />
        <p className="flex-1 text-zinc-300">Поставте біржу на головний екран — відкривається як додаток.</p>
        <button
          onClick={() => (ios ? setShowIosHelp((v) => !v) : install())}
          className="px-3 py-2 rounded-lg bg-marking text-black font-bold whitespace-nowrap"
        >
          Встановити
        </button>
        <button onClick={dismiss} aria-label="Більше не показувати" className="text-zinc-500 hover:text-white text-xl leading-none px-1">×</button>
      </div>
      {showIosHelp && <IosHelp />}
    </div>
  );
}

function IosHelp() {
  return (
    <p className="mt-3 text-zinc-400 leading-relaxed">
      На iPhone: натисніть <b className="text-white">«Поділитися»</b> (квадрат зі стрілкою внизу Safari) → <b className="text-white">«На екран Додому»</b> → «Додати».
    </p>
  );
}

/** Постійний пункт у налаштуваннях */
export function InstallAppSettings() {
  const { prompt, installed, ios, install } = useInstall();
  const [note, setNote] = useState("");
  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 mb-6">
      <h2 className="text-xl font-bold mb-2">Додаток на телефон</h2>
      {installed ? (
        <p className="text-green-400 text-sm">✅ Встановлено — біржа відкривається з іконки на головному екрані.</p>
      ) : (
        <>
          <p className="text-zinc-400 text-sm">Іконка на головному екрані, відкривається на весь екран, без адресного рядка. Без Play Market — оновлюється сама.</p>
          {ios ? (
            <IosHelp />
          ) : (
            <button
              onClick={async () => {
                if (!(await install())) setNote("Відкрийте сайт у Chrome на телефоні — там з'явиться кнопка встановлення (меню ⋮ → «Додати на головний екран»).");
              }}
              className="mt-4 px-5 py-2.5 rounded-xl bg-marking text-black font-bold"
            >
              📲 Встановити
            </button>
          )}
          {note && <p className="text-zinc-400 text-sm mt-3">{note}</p>}
          {!prompt && !ios && !note && <p className="text-zinc-500 text-xs mt-2">На комп'ютері встановлювати не обов'язково — це зручно саме на телефоні.</p>}
        </>
      )}
    </div>
  );
}
