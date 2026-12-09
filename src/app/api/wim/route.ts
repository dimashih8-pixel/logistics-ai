import { NextResponse } from "next/server";
import { requireAdmin } from "../../../lib/api";
import { getWimSites } from "../../../lib/wim";

// Перевірка/оновлення мапи вагових рамок: адміністратор або власник за ?key=TELEGRAM_WEBHOOK_SECRET.
// ?refresh=1 — завантажити свіжу мапу зараз.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!(secret && url.searchParams.get("key") === secret)) {
    const { error } = await requireAdmin();
    if (error) return error;
  }
  const { sites, at } = await getWimSites({ force: url.searchParams.get("refresh") === "1" });
  const groups: Record<string, number> = {};
  for (const s of sites) groups[s.group || "—"] = (groups[s.group || "—"] || 0) + 1;
  return NextResponse.json({
    total: sites.length,
    updated: new Date(at).toLocaleString("uk-UA", { timeZone: "Europe/Kyiv" }),
    groups,
    sample: sites.slice(0, 3),
  });
}
