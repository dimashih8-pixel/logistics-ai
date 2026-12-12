// Український номер телефону: завжди зберігаємо як +380XXXXXXXXX (9 цифр після коду країни).
// Приймаємо будь-який звичний запис: +380 99 123 45 67, 380991234567, 0991234567, 991234567.

export const UA_PREFIX = "+380";

/** Повертає +380XXXXXXXXX або null, якщо це не український номер */
export function normalizeUaPhone(input: string | null | undefined): string | null {
  const d = String(input ?? "").replace(/\D/g, "");
  let local: string | null = null;
  if (d.length === 12 && d.startsWith("380")) local = d.slice(3);
  else if (d.length === 10 && d.startsWith("0")) local = d.slice(1);
  else if (d.length === 9) local = d;
  if (!local || local.startsWith("0")) return null;
  return `${UA_PREFIX}${local}`;
}

/** 9 цифр після +380 — для поля вводу (з будь-якого збереженого запису) */
export function localPart(input: string | null | undefined): string {
  const n = normalizeUaPhone(input);
  if (n) return n.slice(UA_PREFIX.length);
  const d = String(input ?? "").replace(/\D/g, "");
  return (d.startsWith("380") ? d.slice(3) : d.replace(/^0/, "")).slice(0, 9);
}
