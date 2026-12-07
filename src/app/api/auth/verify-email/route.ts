import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";
import { badRequest, validationError, serverError } from "../../../../lib/api";
import { tokenSchema } from "../../../../lib/validation";
import { consumeToken } from "../../../../lib/tokens";

// Підтвердження email за посиланням з листа
export async function POST(req: Request) {
  try {
    const parsed = tokenSchema.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);

    const result = await consumeToken(parsed.data.token, "VERIFY_EMAIL");
    if ("error" in result) return badRequest(result.error);

    await prisma.user.update({ where: { id: result.userId }, data: { emailVerified: new Date() } });
    return NextResponse.json({ message: "Email підтверджено" });
  } catch (e) {
    return serverError("verify-email:", e);
  }
}
