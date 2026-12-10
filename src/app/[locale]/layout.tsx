import { Navbar } from '../../components/Navbar';
import type { Metadata } from "next";
import "../globals.css";
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import { Providers } from '../../components/Providers';
import { notFound } from 'next/navigation';
import { isLocale } from '../../i18n/routing';
import { EmailVerifyBanner } from '../../components/EmailVerifyBanner';
import { AiHelpWidget } from '../../components/AiHelpWidget';
import { ServiceWorker } from '../../components/InstallApp';
import Link from 'next/link';

// Unbounded — український шрифт для заголовків; Manrope — для тексту. Обидва з кирилицею.
// Шрифти підвантажує браузер: збірка на Vercel більше не залежить від того, чи відповів Google Fonts
const FONTS_CSS = "https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Unbounded:wght@500;700;900&display=swap";

const SITE_URL = (process.env.APP_URL || "https://logistics-ai-w5md.vercel.app").replace(/\/$/, "");
const DESCRIPTION = "Українська вантажна біржа, яка працює на водія: ШІ-диспетчер сам підбирає вантажі, а вони приходять у Telegram.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "LOGISTICS AI — вантажна біржа",
  description: DESCRIPTION,
  // Картка посилання в Telegram, Viber, Facebook
  openGraph: {
    type: "website",
    siteName: "LOGISTICS AI",
    title: "LOGISTICS AI — вантажна біржа, яка працює на водія",
    description: DESCRIPTION,
    locale: "uk_UA",
    images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "LOGISTICS AI — вантажна біржа" }],
  },
  twitter: { card: "summary_large_image", images: ["/og.jpg"] },
  // iPhone: «На екран Додому» відкриває сайт на весь екран
  appleWebApp: { capable: true, title: "Logistics AI", statusBarStyle: "black-translucent" },
};

export const viewport = { themeColor: "#0b0f17" };

export default async function RootLayout(props: {
  children: React.ReactNode;
  params: Promise<{locale: string}>;
}) {
  const params = await props.params;
  const locale = params.locale;

  // /xx/... с неизвестным языком — 404, а не страница с битой локалью
  if (!isLocale(locale)) notFound();

  setRequestLocale(locale);
  
  const messages = await getMessages();

  return (
    <html lang={locale}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href={FONTS_CSS} />
      </head>
      <body className="font-body">
        <Providers>
          <NextIntlClientProvider messages={messages}>
           <Navbar /> {props.children}
           <EmailVerifyBanner />
           <AiHelpWidget />
           <ServiceWorker />
           <footer className="relative z-10 bg-zinc-950 border-t border-zinc-900 text-zinc-500 text-xs pt-6 pb-28 px-4 text-center flex flex-wrap justify-center gap-x-4 gap-y-2">
             <span>© {new Date().getFullYear()} LOGISTICS AI</span>
             <Link href="/uk/how-it-works" className="hover:text-white underline">Як це працює</Link>
             <Link href="/uk/terms" className="hover:text-white underline">Умови користування</Link>
             <Link href="/uk/privacy" className="hover:text-white underline">Політика конфіденційності</Link>
             <Link href="/uk/support" className="hover:text-white underline">Підтримка</Link>
           </footer>
          </NextIntlClientProvider>
        </Providers>
      </body>
    </html>
  );
}