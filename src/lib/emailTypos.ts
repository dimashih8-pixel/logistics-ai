// Типові описки в доменах пошти: "gmai.com" замість "gmail.com" тощо.
// Через них людина не може увійти (на телефоні пише правильно) і не отримує листів.
export const DOMAIN_TYPOS: Record<string, string[]> = {
  "gmail.com": ["gmai.com", "gmial.com", "gmal.com", "gmil.com", "gmail.co", "gmail.con", "gmail.cm", "gmaill.com", "gamil.com", "gnail.com", "gmail.ru", "gmail.ua", "gmail.com.ua", "g-mail.com"],
  "ukr.net": ["ukr.ne", "ukr.nt", "urk.net", "ukr.nett", "ukrnet.com", "ukr.com"],
  "i.ua": ["i.ue", "i.au"],
  "icloud.com": ["iclod.com", "icloud.co", "icoud.com", "icloud.con"],
  "outlook.com": ["outlok.com", "outlook.co", "outloo.com"],
  "yahoo.com": ["yaho.com", "yahoo.co", "yahooo.com"],
};

const TYPO_TO_DOMAIN: Record<string, string> = Object.fromEntries(
  Object.entries(DOMAIN_TYPOS).flatMap(([good, bad]) => bad.map((b) => [b, good]))
);

/** "ivan@gmai.com" -> "ivan@gmail.com"; null, якщо описки немає */
export function suggestEmailFix(email: string): string | null {
  const [local, domain] = email.trim().toLowerCase().split("@");
  if (!local || !domain) return null;
  const good = TYPO_TO_DOMAIN[domain];
  return good ? `${local}@${good}` : null;
}

/** Для правильної адреси — варіанти з описками, під якими акаунт міг бути зареєстрований */
export function typoVariants(email: string): string[] {
  const [local, domain] = email.trim().toLowerCase().split("@");
  if (!local || !domain) return [];
  return (DOMAIN_TYPOS[domain] || []).map((d) => `${local}@${d}`);
}
