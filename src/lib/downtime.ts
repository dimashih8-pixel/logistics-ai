/**
 * Простій машини на завантаженні та розвантаженні.
 *
 * Правило: перша година безкоштовна, далі оплачується кожна розпочата година
 * за ставкою перевізника (грн/год), погодженою в його пропозиції.
 *   45 хв  -> 0 платних годин
 *   1 г 10 хв -> 1 платна година
 *   2 г 01 хв -> 2 платні години
 * Таймер завантаження: «Прибув на завантаження» -> «Завантажено».
 * Таймер розвантаження: «Прибув на розвантаження» -> «Розвантажено» (водій) або «Підтвердити отримання» (замовник).
 *
 * Спільний для сервера і сторінок (без звернень до бази).
 */

export const FREE_MINUTES = 60;

export type WaitSegment = {
  startedAt: string | Date | null;
  endedAt: string | Date | null;
};

export type WaitCalc = {
  started: boolean;
  running: boolean;
  minutes: number;
  freeLeftMinutes: number;
  paidHours: number;
  charge: number;
};

const ms = (d: string | Date) => new Date(d).getTime();

export function calcWait(seg: WaitSegment, ratePerHour: number | null | undefined, now = Date.now()): WaitCalc {
  if (!seg.startedAt) return { started: false, running: false, minutes: 0, freeLeftMinutes: FREE_MINUTES, paidHours: 0, charge: 0 };
  const end = seg.endedAt ? ms(seg.endedAt) : now;
  const minutes = Math.max(0, Math.floor((end - ms(seg.startedAt)) / 60_000));
  const paidHours = minutes > FREE_MINUTES ? Math.ceil((minutes - FREE_MINUTES) / 60) : 0;
  return {
    started: true,
    running: !seg.endedAt,
    minutes,
    freeLeftMinutes: Math.max(0, FREE_MINUTES - minutes),
    paidHours,
    charge: ratePerHour ? paidHours * ratePerHour : 0,
  };
}

/** Нараховано лише за завершені відрізки (поки таймер іде — сума ще не остаточна) */
export function finishedWaitCharge(o: {
  waitRatePerHour: number | null;
  loadingArrivedAt: Date | null;
  loadingDoneAt: Date | null;
  unloadingArrivedAt: Date | null;
  unloadingDoneAt: Date | null;
}) {
  const l = o.loadingDoneAt ? calcWait({ startedAt: o.loadingArrivedAt, endedAt: o.loadingDoneAt }, o.waitRatePerHour) : null;
  const u = o.unloadingDoneAt ? calcWait({ startedAt: o.unloadingArrivedAt, endedAt: o.unloadingDoneAt }, o.waitRatePerHour) : null;
  return (l?.charge ?? 0) + (u?.charge ?? 0);
}

/**
 * Підказка ставки за вантажопідйомністю — лише стартове значення у формі,
 * перевізник змінює її під себе. Це не ринкові дані.
 */
export function suggestWaitRate(capacityKg: number) {
  if (capacityKg <= 3500) return 300;
  if (capacityKg <= 10000) return 500;
  if (capacityKg <= 20000) return 700;
  return 900;
}

export const formatMinutes = (m: number) => {
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return h ? `${h} год ${mm} хв` : `${mm} хв`;
};
