import { NextResponse } from "next/server";
import { prisma } from "../../../lib/db";
import bcrypt from "bcryptjs";
import { badRequest, validationError, serverError } from "../../../lib/api";
import { registerSchema } from "../../../lib/validation";

export async function POST(req: Request) {
  try {
    const parsed = registerSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { email, password, name, phone, role } = parsed.data;

    const existingUser = await prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
    });
    if (existingUser) return badRequest("Користувач вже існує");

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      // role уже проверена схемой: только CUSTOMER или CARRIER
      data: { email, passwordHash, name, phone, role },
    });

    return NextResponse.json({ message: "Успішно", user: { id: user.id, email: user.email } }, { status: 201 });
  } catch (error) {
    return serverError("Помилка реєстрації:", error);
  }
}
