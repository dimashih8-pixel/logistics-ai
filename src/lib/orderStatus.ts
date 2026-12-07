// Общие для сервера и страниц: подписи статусов и правила переходов заказа.

export const STATUS_LABELS: Record<string, string> = {
  PUBLISHED: "Опубліковано",
  CARRIER_SELECTED: "Очікує підтвердження перевізника",
  CONFIRMED: "Підтверджено",
  ARRIVED_LOADING: "Прибув на завантаження",
  LOADED: "Завантажено",
  IN_TRANSIT: "В дорозі",
  ARRIVED_UNLOADING: "Прибув на розвантаження",
  DELIVERED: "Отримання підтверджено",
  COMPLETED: "Завершено",
  CANCELLED: "Скасовано",
};

export const translateStatus = (status: string) => STATUS_LABELS[status] || status;

// Этапы заказа по порядку (для шкалы прогресса)
export const ORDER_STAGES = [
  "PUBLISHED",
  "CARRIER_SELECTED",
  "CONFIRMED",
  "ARRIVED_LOADING",
  "LOADED",
  "IN_TRANSIT",
  "ARRIVED_UNLOADING",
  "DELIVERED",
  "COMPLETED",
] as const;

export type OrderStage = (typeof ORDER_STAGES)[number];

type Side = "carrier" | "customer" | "any";

// Кто может перевести заказ в статус и из какого статуса.
// Переход CARRIER_SELECTED -> CONFIRMED идёт отдельно, через ответ перевозчика (/respond).
export const TRANSITIONS: Record<string, { from: string[]; by: Side; action: string }> = {
  ARRIVED_LOADING: { from: ["CONFIRMED"], by: "carrier", action: "Прибув на завантаження" },
  // Завантаження може відмітити будь-яка сторона — так таймер простою не "затягне" жодна з них
  LOADED: { from: ["ARRIVED_LOADING"], by: "any", action: "Завантажено" },
  IN_TRANSIT: { from: ["LOADED"], by: "carrier", action: "Відправився" },
  ARRIVED_UNLOADING: { from: ["IN_TRANSIT"], by: "carrier", action: "Прибув на розвантаження" },
  DELIVERED: { from: ["ARRIVED_UNLOADING"], by: "customer", action: "Підтвердити отримання" },
  // Завершить может любая сторона: так и старые заказы (где DELIVERED ставил перевозчик) не зависнут
  COMPLETED: { from: ["DELIVERED"], by: "any", action: "Завершити замовлення" },
};

/** Какие кнопки показать этой стороне при текущем статусе */
export function nextActions(status: string, side: "carrier" | "customer") {
  return Object.entries(TRANSITIONS)
    .filter(([, t]) => t.from.includes(status) && (t.by === side || t.by === "any"))
    .map(([to, t]) => ({ to, label: t.action }));
}

/** Статусы, в которых контакты и чат уже открыты */
export const isConfirmedStage = (status: string) =>
  !["PUBLISHED", "CARRIER_SELECTED", "CANCELLED"].includes(status);
