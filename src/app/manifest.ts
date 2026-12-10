import type { MetadataRoute } from "next";

// Сайт як додаток на телефоні (PWA): іконка на головному екрані, відкривається на весь екран
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "LOGISTICS AI — вантажна біржа",
    short_name: "Logistics AI",
    description: "Вантажі для водіїв і перевізники для замовників — з ШІ-диспетчером.",
    lang: "uk",
    start_url: "/uk/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0b0f17",
    theme_color: "#0b0f17",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
