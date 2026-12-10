// Сервіс-воркер LOGISTICS AI: лише сторінка «Немає зв'язку», коли інтернет пропав.
// Нічого з сайту не кешуємо, щоб завжди були свіжі вантажі й ціни.
const OFFLINE = "/offline.html";
const CACHE = "logistics-offline-v1";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add(OFFLINE)));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE)));
});
