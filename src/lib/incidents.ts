/**
 * Зрив перевезення і воєнні обставини (форс-мажор) — правила.
 * Спільні для сервера і сторінок (без звернень до бази).
 *
 * Зрив: завжди є винна сторона, вона сплачує компенсацію іншій напряму (Біржа лише фіксує суму).
 * Форс-мажор (воєнні обставини): без штрафів для обох сторін.
 * Відсотки — стартові значення правил Біржі, а не ринкові дані.
 */

export type Side = "carrier" | "customer";
export type IncidentKind = "DISRUPTION" | "FORCE_MAJEURE";

export type IncidentRule = {
  kind: IncidentKind;
  label: string;
  hint: string;
  /** Хто може повідомити */
  by: Side | "any";
  /** Хто винен (для зриву) */
  guilty: Side | null;
  /** Компенсація у % від ціни перевезення */
  percent: number;
  /** На яких етапах можна повідомити */
  statuses: string[];
  /** "always" — перевезення скасовується; "optional" — сторона обирає: затримка чи скасування; "never" — лише затримка */
  cancel: "always" | "optional" | "never";
};

const BEFORE_LOADING = ["CONFIRMED", "ARRIVED_LOADING"];
const ACTIVE = ["CONFIRMED", "ARRIVED_LOADING", "LOADED", "IN_TRANSIT", "ARRIVED_UNLOADING"];

export const INCIDENT_RULES: Record<string, IncidentRule> = {
  // ---------- Зрив перевезення ----------
  OVERLOAD: {
    kind: "DISRUPTION",
    label: "Перевантаження",
    hint: "Вантаж перевищує заявлену вагу чи об'єм — ви відмовляєтесь везти. Замовник компенсує подачу авто і штрафи на вагових контролях.",
    by: "carrier",
    guilty: "customer",
    percent: 20,
    statuses: BEFORE_LOADING,
    cancel: "always",
  },
  LOADING_REFUSED: {
    kind: "DISRUPTION",
    label: "Відмова на завантаженні",
    hint: "Склад чи вантажна компанія відмовилися від машини. Замовник компенсує подачу авто і простій.",
    by: "carrier",
    guilty: "customer",
    percent: 20,
    statuses: BEFORE_LOADING,
    cancel: "always",
  },
  NO_SHOW: {
    kind: "DISRUPTION",
    label: "Авто не прибуло",
    hint: "Перевізник не приїхав на завантаження і не попередив. Перевізник сплачує компенсацію.",
    by: "customer",
    guilty: "carrier",
    percent: 10,
    statuses: ["CONFIRMED"],
    cancel: "always",
  },
  CARRIER_CANCEL: {
    kind: "DISRUPTION",
    label: "Не зможу виконати рейс",
    hint: "Відмова перевізника після підтвердження. Якщо до завантаження більше 24 год — без штрафу, лише позначка в рейтингу.",
    by: "carrier",
    guilty: "carrier",
    percent: 10,
    statuses: ["CONFIRMED"],
    cancel: "always",
  },

  // ---------- Воєнні обставини (форс-мажор) ----------
  AIR_ALERT: {
    kind: "FORCE_MAJEURE",
    label: "Повітряна тривога / обстріл",
    hint: "Тривога чи обстріл на маршруті або складі. Час тривоги не оплачується як простій.",
    by: "any",
    guilty: null,
    percent: 0,
    statuses: ACTIVE,
    cancel: "optional",
  },
  CURFEW: {
    kind: "FORCE_MAJEURE",
    label: "Комендантська година",
    hint: "Рух неможливий через комендантську годину — строк доставки зсувається.",
    by: "any",
    guilty: null,
    percent: 0,
    statuses: ACTIVE,
    cancel: "never",
  },
  BLACKOUT: {
    kind: "FORCE_MAJEURE",
    label: "Відключення світла",
    hint: "Через відключення склад не може завантажити чи розвантажити машину.",
    by: "any",
    guilty: null,
    percent: 0,
    statuses: ACTIVE,
    cancel: "optional",
  },
  ROAD_CLOSED: {
    kind: "FORCE_MAJEURE",
    label: "Закрита дорога / блокпост",
    hint: "Дорогу перекрито — потрібен об'їзд. Доплату за додаткові км сторони погоджують між собою.",
    by: "any",
    guilty: null,
    percent: 0,
    statuses: ACTIVE,
    cancel: "optional",
  },
  BORDER_CLOSED: {
    kind: "FORCE_MAJEURE",
    label: "Закриття кордону / пункту пропуску",
    hint: "Кордон чи пункт пропуску закрито — строк доставки зсувається.",
    by: "any",
    guilty: null,
    percent: 0,
    statuses: ACTIVE,
    cancel: "optional",
  },
  DRIVER_MOBILIZED: {
    kind: "FORCE_MAJEURE",
    label: "Водія затримали / мобілізували",
    hint: "Без штрафу, якщо ви одразу повідомили замовника або пропонуєте заміну водія чи авто (напишіть про це в описі).",
    by: "carrier",
    guilty: null,
    percent: 0,
    statuses: ACTIVE,
    cancel: "optional",
  },
  RISK_ZONE: {
    kind: "FORCE_MAJEURE",
    label: "Небезпечний маршрут (зона бойових дій)",
    hint: "Маршрут проходить через зону активних бойових дій — перевізник може відмовитися без штрафу.",
    by: "carrier",
    guilty: null,
    percent: 0,
    statuses: BEFORE_LOADING,
    cancel: "always",
  },
  WAR_DAMAGE: {
    kind: "FORCE_MAJEURE",
    label: "Пошкодження внаслідок обстрілу",
    hint: "Вантаж чи авто пошкоджено обстрілом. Обов'язково збережіть фото, акт і довідку ДСНС чи поліції.",
    by: "any",
    guilty: null,
    percent: 0,
    statuses: ACTIVE,
    cancel: "optional",
  },
};

export const INCIDENT_STATUS_LABELS: Record<string, string> = {
  pending: "Очікує відповіді іншої сторони",
  accepted: "Погоджено",
  disputed: "Оскаржено — розглядає адміністрація",
};

/** Скільки годин є в іншої сторони, щоб оскаржити. Після цього — вважається погодженим. */
export const AUTO_ACCEPT_HOURS = 48;
/** Скільки зривів з власної вини за 30 днів — сигнал адміністрації */
export const STRIKES_LIMIT = 3;
/** Пізніше, ніж за стільки годин до завантаження, відмова перевізника — зі штрафом */
export const FREE_CANCEL_HOURS = 24;

/** Причини, доступні цій стороні на поточному етапі */
export function availableReasons(status: string, side: Side) {
  return Object.entries(INCIDENT_RULES)
    .filter(([, r]) => r.statuses.includes(status) && (r.by === "any" || r.by === side))
    .map(([code, r]) => ({ code, ...r }));
}

/** Відсоток компенсації з урахуванням правила 24 год для відмови перевізника */
export function effectivePercent(code: string, loadingDate: Date | string, now = Date.now()) {
  const r = INCIDENT_RULES[code];
  if (!r) return 0;
  if (code === "CARRIER_CANCEL" && new Date(loadingDate).getTime() - now >= FREE_CANCEL_HOURS * 3600_000) return 0;
  return r.percent;
}

export const penaltyFromPercent = (price: number, percent: number) => Math.round((price * percent) / 100);
