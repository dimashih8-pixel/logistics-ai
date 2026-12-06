import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { auth } from "./auth";

export type SessionUser = {
  id: string;
  role: "CUSTOMER" | "CARRIER" | "ADMIN";
  name?: string | null;
  email?: string | null;
};

/** Текущий пользователь из сессии. Только отсюда берём id — никогда из тела запроса. */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const session = await auth();
  const user = session?.user as any;
  if (!user?.id) return null;
  return { id: user.id, role: user.role, name: user.name, email: user.email };
}

export const unauthorized = () =>
  NextResponse.json({ error: "Потрібно увійти в акаунт" }, { status: 401 });

export const forbidden = (msg = "Немає доступу") =>
  NextResponse.json({ error: msg }, { status: 403 });

export const notFound = (msg = "Не знайдено") =>
  NextResponse.json({ error: msg }, { status: 404 });

export const badRequest = (msg: string) =>
  NextResponse.json({ error: msg }, { status: 400 });

export const conflict = (msg: string) =>
  NextResponse.json({ error: msg }, { status: 409 });

export function validationError(err: ZodError) {
  const first = err.issues[0];
  const field = first?.path.join(".");
  return badRequest(field ? `Невірне поле «${field}»: ${first.message}` : "Невірні дані");
}

export function serverError(context: string, error: unknown) {
  console.error(context, error);
  return NextResponse.json({ error: "Помилка сервера" }, { status: 500 });
}
