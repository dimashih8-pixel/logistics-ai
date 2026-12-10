import type { MetadataRoute } from "next";

// Карта сайту для Google: лише публічні сторінки
export default function sitemap(): MetadataRoute.Sitemap {
  const base = (process.env.APP_URL || "https://logistics-ai-w5md.vercel.app").replace(/\/$/, "");
  const now = new Date();
  const pages: [string, number, MetadataRoute.Sitemap[number]["changeFrequency"]][] = [
    ["/uk", 1, "daily"],
    ["/uk/search", 0.9, "hourly"],
    ["/uk/how-it-works", 0.8, "monthly"],
    ["/uk/register", 0.7, "monthly"],
    ["/uk/login", 0.4, "yearly"],
    ["/uk/support", 0.4, "yearly"],
    ["/uk/terms", 0.3, "yearly"],
    ["/uk/privacy", 0.3, "yearly"],
  ];
  return pages.map(([path, priority, changeFrequency]) => ({ url: `${base}${path}`, lastModified: now, changeFrequency, priority }));
}
