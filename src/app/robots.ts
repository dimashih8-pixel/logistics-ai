import type { MetadataRoute } from "next";

// Пошуковикам — публічні сторінки; кабінети, адмінку і API не індексувати
export default function robots(): MetadataRoute.Robots {
  const base = (process.env.APP_URL || "https://logistics-ai-w5md.vercel.app").replace(/\/$/, "");
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/uk/dashboard", "/uk/admin", "/uk/reset-password", "/uk/verify-email"] }],
    sitemap: `${base}/sitemap.xml`,
  };
}
