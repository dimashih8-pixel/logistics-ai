import { NextResponse } from "next/server";
import { getCurrentUser, unauthorized, serverError } from "../../../../lib/api";
import { getPrefs, savePrefs } from "../../../../lib/notifPrefs";

export async function GET() {
  try {
    const me = await getCurrentUser();
    if (!me) return unauthorized();
    return NextResponse.json((await getPrefs([me.id])).get(me.id));
  } catch (e) {
    return serverError("notif prefs GET:", e);
  }
}

export async function PUT(req: Request) {
  try {
    const me = await getCurrentUser();
    if (!me) return unauthorized();
    const body = await req.json().catch(() => ({}));
    return NextResponse.json(await savePrefs(me.id, body));
  } catch (e) {
    return serverError("notif prefs PUT:", e);
  }
}
