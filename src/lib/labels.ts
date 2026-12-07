// Українські назви для значень з бази (на сайті не показуємо англійські коди на кшталт TENT)

export const BODY_TYPES: [string, string][] = [
  ["TENT", "Тент"],
  ["ISOTHERM", "Ізотерм"],
  ["REEFER", "Рефрижератор"],
  ["FLATBED", "Бортова"],
  ["TIPPER", "Самоскид"],
  ["VAN", "Фургон"],
  ["CONTAINER", "Контейнеровоз"],
  ["TRAWLER", "Трал"],
  ["TIMBER", "Лісовоз"],
  ["GRAIN", "Зерновоз"],
  ["GRAIN_TIPPER", "Зерновоз-самоскид"],
  ["TANKER_GAS", "Цистерна газова"],
  ["TANKER_FOOD", "Цистерна харчова"],
  ["TANKER_CHEM", "Цистерна хім."],
  ["CEMENT", "Цементовоз"],
  ["POULTRY", "Птахівоз"],
  ["LIVESTOCK", "Скотовоз"],
  ["CAR_CARRIER", "Автовоз"],
  ["BUS", "Автобус"],
  ["MANIPULATOR", "Маніпулятор"],
  ["PLATFORM", "Платформа"],
  ["OTHER", "Інше"],
];

const BODY_TYPE_MAP: Record<string, string> = Object.fromEntries(BODY_TYPES);
export const bodyTypeLabel = (code: string) => BODY_TYPE_MAP[code] || code;

/** Вага для людей: 5000 -> "5 т", 1500 -> "1,5 т", 300 -> "0,3 т" */
export const tons = (kg: number | null | undefined) =>
  kg == null ? "—" : `${(kg / 1000).toLocaleString("uk-UA", { maximumFractionDigits: 2 })} т`;
