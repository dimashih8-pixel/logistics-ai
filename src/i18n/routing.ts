// Сайт поки лише українською. Щоб додати мову — допиши її сюди і в messages/<мова>.json
export const locales = ["uk"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "uk";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (locales as readonly string[]).includes(value);
}
