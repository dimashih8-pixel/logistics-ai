// Перевірка контрольної цифри кодів — без інтернету і без лімітів.
// Відсікає вигадані коди й описки ще до того, як заявка потрапить адміністратору.
// Це НЕ перевірка в реєстрі: справжній, але закритий ФОП/компанія пройде.

/** Код ЄДРПОУ (8 цифр): остання цифра — контрольна */
export function isValidEdrpou(code: string): boolean {
  if (!/^\d{8}$/.test(code)) return false;
  const d = code.split("").map(Number);
  const n = Number(code);
  // Для кодів між 30 000 000 і 60 000 000 ваги зсунуті
  const base = n < 30_000_000 || n > 60_000_000 ? [1, 2, 3, 4, 5, 6, 7] : [7, 1, 2, 3, 4, 5, 6];
  const sum = (w: number[]) => w.reduce((s, wi, i) => s + wi * d[i], 0) % 11;
  let check = sum(base);
  if (check >= 10) {
    check = sum(base.map((w) => w + 2));
    if (check >= 10) check = 0;
  }
  return check === d[7];
}

/** ІПН / РНОКПП фізособи (10 цифр): остання цифра — контрольна, перші 5 — дата народження */
export function isValidRnokpp(code: string): boolean {
  if (!/^\d{10}$/.test(code)) return false;
  const d = code.split("").map(Number);
  const w = [-1, 5, 7, 9, 4, 6, 10, 5, 7];
  const sum = w.reduce((s, wi, i) => s + wi * d[i], 0);
  const check = (((sum % 11) + 11) % 11) % 10;
  if (check !== d[9]) return false;
  // Перші 5 цифр — кількість днів від 31.12.1899: людина має бути від 16 до 100 років
  const born = new Date(Date.UTC(1899, 11, 31) + Number(code.slice(0, 5)) * 86_400_000);
  const age = (Date.now() - born.getTime()) / (365.25 * 86_400_000);
  return age >= 16 && age <= 100;
}
