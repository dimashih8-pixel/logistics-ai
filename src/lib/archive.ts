// Вантажі, дата завантаження яких минула, а перевізника так і не обрали, — знімаємо з біржі,
// щоб на головній і в пошуку не висіли "мертві" вантажі. Замовник може продовжити вантаж з новою датою.
import { prisma } from "./db";
import { appUrl, esc, notifyUser } from "./telegram";

/** Початок сьогоднішнього дня за Києвом (з урахуванням літнього/зимового часу) */
export function kyivDayStart(d = new Date()) {
  const day = d.toLocaleDateString("sv-SE", { timeZone: "Europe/Kyiv" }); // YYYY-MM-DD
  const kyivNoon = new Date(`${day}T12:00:00Z`);
  const offsetH = Number(
    kyivNoon.toLocaleString("en-US", { timeZone: "Europe/Kyiv", hour: "2-digit", hourCycle: "h23" })
  ) - 12; // 2 взимку, 3 влітку
  return new Date(`${day}T00:00:00${offsetH >= 0 ? "+" : "-"}0${Math.abs(offsetH)}:00`);
}

let lastRun = 0;
export async function archiveStaleCargos() {
  if (Date.now() - lastRun < 10 * 60_000) return 0; // не частіше разу на 10 хв
  lastRun = Date.now();

  const stale = await prisma.cargo.findMany({
    where: { status: "PUBLISHED", order: null, loadingDate: { lt: kyivDayStart() } },
    select: { id: true, customerId: true, fromCity: true, toCity: true, loadingDate: true },
    take: 200,
  });
  if (!stale.length) return 0;

  const ids = stale.map((c) => c.id);
  await prisma.$transaction([
    prisma.cargo.updateMany({ where: { id: { in: ids }, status: "PUBLISHED" }, data: { status: "CANCELLED" } }),
    prisma.cargoNotification.updateMany({ where: { cargoId: { in: ids }, status: "pending" }, data: { status: "expired" } }),
  ]);
  console.log(`Архів: знято з біржі вантажів із минулою датою: ${ids.length}`);

  await Promise.allSettled(
    stale.map((c) =>
      notifyUser(
        c.customerId,
        `📦 <b>Вантаж знято з біржі</b>\n${esc(c.fromCity)} → ${esc(c.toCity)}\nДата завантаження (${c.loadingDate.toLocaleDateString("uk-UA", { timeZone: "Europe/Kyiv" })}) минула, а перевізника не обрано.\nЯкщо вантаж ще актуальний — продовжіть його з новою датою.`,
        [[{ text: "Продовжити вантаж", url: `${appUrl()}/uk/dashboard/my-cargos` }]]
      )
    )
  );
  return ids.length;
}
