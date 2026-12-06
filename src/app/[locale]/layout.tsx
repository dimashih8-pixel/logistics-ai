import { Navbar } from '../../components/Navbar';
import type { Metadata } from "next";
import "../globals.css";
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import { Providers } from '../../components/Providers';
import { notFound } from 'next/navigation';
import { isLocale } from '../../i18n/routing';

export const metadata: Metadata = {
  title: "LOGISTICS AI",
  description: "Українська логістична біржа",
};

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
      <body>
        <Providers>
          <NextIntlClientProvider messages={messages}>
           <Navbar /> {props.children}
          </NextIntlClientProvider>
        </Providers>
      </body>
    </html>
  );
}