import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/db";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const cargo = await prisma.cargo.findUnique({
      where: { id },
      include: { customer: true }
    });
    if (!cargo) return NextResponse.json({ error: "Не знайдено" }, { status: 404 });
    return NextResponse.json(cargo);
  } catch (error) {
    return NextResponse.json({ error: "Помилка сервера" }, { status: 500 });
  }
}

// Удаление груза
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    
    // Удаляем связанные предложения и уведомления, чтобы не было ошибки
    await prisma.offer.deleteMany({ where: { cargoId: id } });
    await prisma.cargoNotification.deleteMany({ where: { cargoId: id } });
    
    await prisma.cargo.delete({ where: { id } });
    
    return NextResponse.json({ message: "Вантаж видалено" });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Помилка видалення" }, { status: 500 });
  }
}