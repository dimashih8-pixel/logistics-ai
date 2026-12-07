import { formatDistance } from "./geo";

/**
 * Рекомендація диспетчера: порівнює актуальні пропозиції і пояснює вибір.
 * Це прозора формула з реальних даних (ціна, відстань, історія замовлень, рейтинг),
 * а не "чорна скринька" — замовник бачить, за що саме рекомендовано перевізника.
 *
 * Ваги: ціна 45%, відстань до завантаження 20%, надійність (завершені/скасовані) 20%, рейтинг 15%.
 * Якщо даних немає (новий перевізник, невідома відстань) — нейтральна оцінка, а не штраф і не бонус.
 */

type OfferForRec = {
  id: string;
  status: string;
  price: number;
  distanceKm: number | null;
  etaHours: number | null;
  distanceIsRoad: boolean;
  carrier: {
    rating: number;
    ratingCount?: number;
    completedOrders: number;
    cancelledOrders: number;
    lateOrders?: number;
    confirmedComplaints?: number;
    isVerified: boolean;
  } | null;
};

export type Recommendation = { score: number; best: boolean; reasons: string[] };

const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
};

export function recommendOffers(offers: OfferForRec[]): Map<string, Recommendation> {
  const active = offers.filter((o) => o.status === "pending" || o.status === "selected");
  const result = new Map<string, Recommendation>();
  if (active.length === 0) return result;

  const minPrice = Math.min(...active.map((o) => o.price));

  for (const o of active) {
    const c = o.carrier;
    const reasons: string[] = [];

    // Ціна
    const priceScore = minPrice / o.price;
    if (o.price === minPrice) {
      reasons.push(active.length > 1 ? `найнижча ціна — ${o.price} грн` : `ціна ${o.price} грн`);
    } else {
      const pct = Math.round((o.price / minPrice - 1) * 100);
      reasons.push(`ціна на ${pct}% вища за найнижчу`);
    }

    // Відстань до завантаження
    let distScore = 0.5;
    if (o.distanceKm != null) {
      distScore = Math.max(0, 1 - Math.min(o.distanceKm, 300) / 300);
      const eta = o.etaHours != null ? `, прибуде приблизно за ${o.etaHours} год` : "";
      reasons.push(`машина за ${formatDistance(o.distanceKm, o.distanceIsRoad)} від завантаження${eta}`);
    } else {
      reasons.push("місцезнаходження машини невідоме");
    }

    // Надійність: завершені, скасовані, запізнення, підтверджені скарги
    let relScore = 0.5;
    const done = c?.completedOrders ?? 0;
    const cancelled = c?.cancelledOrders ?? 0;
    const late = c?.lateOrders ?? 0;
    const complaints = c?.confirmedComplaints ?? 0;
    if (done + cancelled > 0) {
      const cancelRate = cancelled / (done + cancelled);
      const lateRate = done ? Math.min(1, late / done) : 0;
      relScore = Math.max(
        0,
        0.6 * Math.min(done, 20) / 20 + 0.25 * (1 - cancelRate) + 0.15 * (1 - lateRate) - 0.15 * Math.min(complaints, 3)
      );
      reasons.push(
        `${done} ${plural(done, "завершене перевезення", "завершені перевезення", "завершених перевезень")}` +
          (cancelled ? `, ${cancelled} ${plural(cancelled, "скасоване", "скасовані", "скасованих")}` : ", без скасувань")
      );
      if (late) reasons.push(`${late} ${plural(late, "запізнення", "запізнення", "запізнень")} на завантаження`);
    } else {
      reasons.push("новий перевізник — історії на платформі ще немає");
    }
    if (complaints) reasons.push(`⚠️ ${complaints} ${plural(complaints, "підтверджена скарга", "підтверджені скарги", "підтверджених скарг")}`);

    // Рейтинг
    let ratingScore = 0.5;
    if (c && c.rating > 0) {
      ratingScore = c.rating / 5;
      reasons.push(`рейтинг ${c.rating.toFixed(1)}${c.ratingCount ? ` (${c.ratingCount} ${plural(c.ratingCount, "відгук", "відгуки", "відгуків")})` : ""}`);
    }

    if (c?.isVerified) reasons.push("документи перевірено");

    const score = Math.round((0.45 * priceScore + 0.2 * distScore + 0.2 * relScore + 0.15 * ratingScore) * 100);
    result.set(o.id, { score, best: false, reasons });
  }

  // Найкраща пропозиція (при рівності — дешевша)
  const bestId = [...result.entries()].sort((a, b) => {
    if (b[1].score !== a[1].score) return b[1].score - a[1].score;
    const pa = active.find((o) => o.id === a[0])!.price;
    const pb = active.find((o) => o.id === b[0])!.price;
    return pa - pb;
  })[0][0];
  if (active.length > 1) result.get(bestId)!.best = true;

  return result;
}
