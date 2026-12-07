import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin();

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false, // не показувати, на чому зроблено сайт
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Лише HTTPS на рік (браузер не відкриє сайт по незахищеному http)
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          // Сайт не можна вбудувати в чужу сторінку (захист від clickjacking)
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          // Браузер не вгадує тип файлів (захист від підміни)
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Не передавати повну адресу сторінки на інші сайти
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Геолокація — лише для самого сайту; камера і мікрофон не потрібні
          { key: "Permissions-Policy", value: "geolocation=(self), camera=(), microphone=(), payment=()" },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);