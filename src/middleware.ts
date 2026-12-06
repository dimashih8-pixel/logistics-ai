import createMiddleware from 'next-intl/middleware';

export default createMiddleware({
  locales: ['uk', 'ru', 'en'],
  defaultLocale: 'uk'
});

export const config = {
  matcher: ['/((?!api|_next|.*\\..*).*)']
};