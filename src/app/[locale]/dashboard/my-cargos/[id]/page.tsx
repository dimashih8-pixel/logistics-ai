"use client";
import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { translateStatus } from "../../../../../lib/orderStatus";
import { tons } from "../../../../../lib/labels";
import { RiskBadge } from "../../../../../components/RiskBadge";
import { RouteMap } from "../../../../../components/RouteMap";

const fmtDist = (km: number | null | undefined, road: boolean) =>
  km == null ? "—" : road ? `${km} км` : `≈ ${km} км`;
const radiusText = (r: number | null | undefined) =>
  r == null ? "ще не розпочато" : r === 0 ? "вся Україна" : `до ${r} км від завантаження`;

export default function CargoDetailsPage() {
  const { id } = useParams();
  const router = useRouter();
  const [cargo, setCargo] = useState<any>(null);
  const [offers, setOffers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  // Екран підтвердження вибору (вантаж, транспорт, ціна)
  const [chosen, setChosen] = useState<any | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (id) {
      Promise.all([
        fetch(`/api/cargos/${id}`).then(res => res.json()),
        fetch(`/api/offers?cargoId=${id}`).then(res => res.json())
      ]).then(([cargoData, offersData]) => {
        setCargo(cargoData?.error ? null : cargoData);
        setOffers(Array.isArray(offersData) ? offersData : []);
        setLoading(false);
      }).catch(() => setLoading(false));
    }
  }, [id]);

  const confirmChoice = async () => {
    if (!chosen) return;
    setSending(true);
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Сервер сам бере перевізника, машину і ціну з пропозиції
      body: JSON.stringify({ offerId: chosen.id }),
    });
    const data = await res.json().catch(() => ({}));
    setSending(false);
    if (res.ok) {
      router.push(`/uk/dashboard/my-orders/${data.order.id}`);
    } else {
      alert(data.error || "Помилка вибору перевізника");
    }
  };

  if (loading) return <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">Завантаження...</div>;
  if (!cargo) return <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">Вантаж не знайдено</div>;

  const canChoose = cargo.status === "PUBLISHED";
  const activeOffers = offers.filter((o) => o.status === "pending" || o.status === "selected");
  const minPrice = activeOffers.length ? Math.min(...activeOffers.map((o) => o.price)) : null;

  return (
    <div className="min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2 mb-8">
          <h1 className="text-3xl font-bold text-white">Вантаж: {cargo.fromCity} → {cargo.toCity} <RiskBadge on={cargo.riskZone} /></h1>
          <Link href="/uk/dashboard/my-cargos" className="text-zinc-400 hover:text-white">← Назад</Link>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 mb-8 space-y-1">
          <h2 className="text-xl font-bold text-white mb-2">{cargo.title}</h2>
          {(cargo.fromAddress || cargo.toAddress) && (
            <p className="text-zinc-400">{cargo.fromAddress || cargo.fromCity} → {cargo.toAddress || cargo.toCity}</p>
          )}
          <p className="text-zinc-400">
            Вага: {tons(cargo.weightKg)} | Об'єм: {cargo.volumeM3 || "-"} м³{cargo.pallets ? ` | Палет: ${cargo.pallets}` : ""}
          </p>
          <p className="text-zinc-400">Ваша ціна: {cargo.priceOffered ? `${cargo.priceOffered} грн` : "не вказана"}</p>
          <p className="text-zinc-400">Статус: <span className="text-yellow-400 font-bold">{translateStatus(cargo.status)}</span></p>
          {cargo.distanceKm != null && (
            <p className="text-zinc-400">
              Маршрут: {fmtDist(cargo.distanceKm, cargo.distanceIsRoad)}{cargo.distanceIsRoad ? " по дорозі" : ""}
              {cargo.routeHours != null ? `, ≈ ${cargo.routeHours} год у дорозі` : ""}
            </p>
          )}
          {cargo.status === "PUBLISHED" && (
            <div className="mt-3 p-3 rounded-xl bg-blue-600/10 border border-blue-600/30 text-sm text-blue-200">
              🤖 AI-диспетчер: пошук машин — {radiusText(cargo.dispatchRadiusKm)}, сповіщено перевізників: {cargo._count?.notifications ?? 0}.
              {cargo.dispatchRadiusKm !== 0 && cargo.dispatchRadiusKm !== 350 && " Якщо за 15 хвилин пропозицій не буде, радіус розшириться (максимум до 350 км)."}
              {cargo.fromLat == null && " Координати місця завантаження не знайдено, тому машини шукаємо по всій Україні."}
            </div>
          )}
          {cargo.status === "PUBLISHED" && !cargo.order && (
            <Link href={`/uk/dashboard/create-cargo?edit=${cargo.id}`} className="inline-block mt-3 px-4 py-2 rounded-lg border border-zinc-600 text-zinc-200 hover:bg-zinc-800 text-sm font-bold">
              ✏️ Редагувати вантаж
            </Link>
          )}
          {cargo.status === "PUBLISHED" && <PriceAdvice cargoId={cargo.id} />}
          {cargo.order && (
            <Link href={`/uk/dashboard/my-orders/${cargo.order.id}`} className="inline-block mt-3 bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-5 rounded-xl">
              Відкрити замовлення →
            </Link>
          )}
        </div>

        <RouteMap cargoId={cargo.id} className="mb-8" />

        <h2 className="text-2xl font-bold text-white mb-4">Пропозиції від перевізників ({offers.length})</h2>

        {(() => {
          const best = offers.find((o) => o.rec?.best);
          if (!best || !canChoose) return null;
          return (
            <div className="mb-4 p-5 rounded-2xl bg-green-600/10 border border-green-600/40">
              <p className="text-green-400 font-bold mb-2">
                🤖 Рекомендація диспетчера: {best.carrier?.name || "перевізник"} — {best.price} грн
              </p>
              <ul className="list-disc list-inside text-zinc-300 text-sm space-y-1">
                {best.rec.reasons.map((r: string) => <li key={r}>{r}</li>)}
              </ul>
              <p className="text-zinc-500 text-xs mt-2">
                Оцінка враховує ціну (45%), відстань до завантаження (20%), надійність (20%) і рейтинг (15%). Остаточний вибір — за вами.
              </p>
            </div>
          );
        })()}

        {offers.length === 0 ? (
          <p className="text-zinc-400">Поки що немає пропозицій.</p>
        ) : (
          <div className="overflow-x-auto bg-zinc-900 border border-zinc-800 rounded-2xl">
            <table className="w-full text-sm text-left">
              <thead className="text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="p-4">Перевізник</th>
                  <th className="p-4">Машина</th>
                  <th className="p-4">Ціна</th>
                  <th className="p-4">Відстань до завантаження</th>
                  <th className="p-4">Прибуття</th>
                  <th className="p-4">Простій</th>
                  <th className="p-4">Оцінка</th>
                  <th className="p-4">Рейтинг</th>
                  <th className="p-4">Завершено</th>
                  <th className="p-4">Зриви</th>
                  <th className="p-4">Запізнення</th>
                  <th className="p-4">Скарги</th>
                  <th className="p-4">Документи</th>
                  <th className="p-4"></th>
                </tr>
              </thead>
              <tbody>
                {offers.map((offer) => {
                  const cr = offer.carrier;
                  const inactive = offer.status === "rejected" || offer.status === "declined";
                  return (
                    <tr key={offer.id} className={`border-b border-zinc-800 last:border-0 ${inactive ? "opacity-50" : ""}`}>
                      <td className="p-4 font-bold">
                        <Link href={`/uk/users/${offer.carrierId}`} className="text-white hover:text-blue-400">{cr?.name || "Невідомо"}</Link>
                      </td>
                      <td className="p-4 text-zinc-300">
                        {offer.vehicle ? `${offer.vehicle.plateNumber || "Без номеру"} · ${tons(offer.vehicle.capacityKg)}` : "Машину видалено"}
                      </td>
                      <td className="p-4">
                        <span className="font-bold text-green-400">{offer.price} грн</span>
                        {minPrice === offer.price && !inactive && activeOffers.length > 1 && (
                          <span className="ml-2 text-xs text-green-500">найнижча</span>
                        )}
                      </td>
                      <td className="p-4 text-zinc-300 whitespace-nowrap">{fmtDist(offer.distanceKm, offer.distanceIsRoad)}</td>
                      <td className="p-4 text-zinc-300 whitespace-nowrap">{offer.etaHours != null ? `≈ ${offer.etaHours} год` : "—"}</td>
                      <td className="p-4 text-zinc-300 whitespace-nowrap">{offer.waitRatePerHour != null ? `${offer.waitRatePerHour} грн/год` : "не оплачується"}</td>
                      <td className="p-4 whitespace-nowrap" title={offer.rec?.reasons?.join("\n")}>
                        {offer.rec ? (
                          <span className={offer.rec.best ? "text-green-400 font-bold" : "text-zinc-300"}>
                            {offer.rec.score}/100{offer.rec.best ? " ★" : ""}
                          </span>
                        ) : "—"}
                      </td>
                      <td className="p-4 text-zinc-300">{cr?.rating > 0 ? `★ ${cr.rating.toFixed(1)} (${cr.ratingCount})` : "Немає відгуків"}</td>
                      <td className="p-4 text-zinc-300">{cr?.completedOrders ?? 0}</td>
                      <td className="p-4 text-zinc-300">{cr?.cancelledOrders ?? 0}</td>
                      <td className="p-4 text-zinc-300">{cr?.lateOrders ?? 0}</td>
                      <td className={`p-4 ${cr?.confirmedComplaints ? "text-red-400 font-bold" : "text-zinc-300"}`}>{cr?.confirmedComplaints ?? 0}</td>
                      <td className="p-4">
                        {cr?.isVerified
                          ? <span className="text-green-400 font-bold">✅ Перевірений</span>
                          : <span className="text-zinc-500">Не перевірено</span>}
                      </td>
                      <td className="p-4 text-right">
                        {canChoose && offer.status === "pending" ? (
                          <button
                            onClick={() => setChosen(offer)}
                            className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded-xl transition whitespace-nowrap"
                          >
                            Обрати
                          </button>
                        ) : (
                          <span className="text-zinc-500 whitespace-nowrap">
                            {offer.status === "selected" ? "Очікує відповіді" :
                             offer.status === "accepted" ? "Прийнято" :
                             offer.status === "declined" ? "Перевізник відмовився" :
                             offer.status === "rejected" ? "Відхилено" : "—"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-zinc-600 text-xs mt-3">
          Рейтинг, перевезення, запізнення і скарги рахуються лише з реальних замовлень на платформі (скарги — лише підтверджені адміністратором). «≈ … км» — відстань по прямій (дорожні дані недоступні). Наведіть на оцінку, щоб побачити пояснення.
        </p>
      </div>

      {/* Екран підтвердження вибору */}
      {chosen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-zinc-900 border border-zinc-700 rounded-3xl w-full max-w-md p-8 shadow-2xl">
            <h2 className="text-2xl font-bold text-white mb-4">Підтвердіть вибір</h2>
            <div className="space-y-2 text-zinc-300 mb-6">
              <p><span className="text-zinc-500">Вантаж:</span> {cargo.title}, {tons(cargo.weightKg)}</p>
              <p><span className="text-zinc-500">Маршрут:</span> {cargo.fromCity} → {cargo.toCity}</p>
              <p><span className="text-zinc-500">Перевізник:</span> {chosen.carrier?.name || "Невідомо"}</p>
              <p><span className="text-zinc-500">Транспорт:</span> {chosen.vehicle ? `${chosen.vehicle.plateNumber || "Без номеру"} · ${tons(chosen.vehicle.capacityKg)}` : "—"}</p>
              <p><span className="text-zinc-500">Ціна:</span> <span className="font-bold text-green-400">{chosen.price} грн</span></p>
              <p>
                <span className="text-zinc-500">Простій:</span>{" "}
                {chosen.waitRatePerHour != null
                  ? `перша година безкоштовна, далі ${chosen.waitRatePerHour} грн за кожну розпочату годину — додається до ціни`
                  : "не оплачується"}
              </p>
            </div>
            <p className="text-zinc-400 text-sm mb-6">
              Перевізник отримає сповіщення і має підтвердити замовлення. До його відповіді замовлення не вважається підтвердженим.
            </p>
            <div className="flex gap-3">
              <button disabled={sending} onClick={confirmChoice} className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold py-3 rounded-xl">
                {sending ? "Надсилаємо..." : "Обрати перевізника"}
              </button>
              <button disabled={sending} onClick={() => setChosen(null)} className="px-5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl">
                Назад
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Порада: на вантаж немає пропозицій, а ціна нижча за ринок
function PriceAdvice({ cargoId }: { cargoId: string }) {
  const [a, setA] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch(`/api/cargos/${cargoId}/price`).then((r) => r.json()).then((d) => setA(d.advice)).catch(() => {});
  }, [cargoId]);
  if (!a) return null;
  const raise = async () => {
    setBusy(true);
    const res = await fetch(`/api/cargos/${cargoId}/price`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ price: a.suggested }),
    });
    setBusy(false);
    if (res.ok) window.location.reload();
    else alert((await res.json().catch(() => ({}))).error || "Не вдалося змінити ціну");
  };
  return (
    <div className="mt-3 p-3 rounded-xl bg-yellow-500/10 border border-yellow-500/30 text-sm text-yellow-100">
      💡 Пропозицій поки немає. Ваша ціна — {a.ownPerKm} грн/км, а ринок зараз ≈ {a.marketPerKm} грн/км (за {a.samples} рейсами).
      <button onClick={raise} disabled={busy} className="block mt-2 px-4 py-2 rounded-lg bg-yellow-500 hover:bg-yellow-400 text-black font-bold disabled:opacity-50">
        ⬆️ Підняти до {a.suggested.toLocaleString("uk-UA")} грн
      </button>
    </div>
  );
}
