import createMiddleware from 'next-intl/middleware';
 
export default createMiddleware({
  locales: ['uk', 'ru', 'en'],
  defaultLocale: 'uk'
});
 
export const config = {
  matcher: [
     '/((?!api|_next/static|_next/image|favicon.ico|uk/search|ru/search|en/search|uk/dashboard/search-cargo|ru/dashboard/search-cargo|en/dashboard/search-cargo).*)',
  ],
};