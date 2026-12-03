import { Navbar } from '../../components/Navbar';
import type { Metadata } from "next";
import "../globals.css";
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import { Providers } from '../../components/Providers';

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