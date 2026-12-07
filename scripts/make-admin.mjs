// Призначити користувача адміністратором.
// Запуск у папці проєкту:  node scripts/make-admin.mjs you@example.com
// Береться DATABASE_URL з файлу .env (той самий, що для сайту).
import { PrismaClient } from "@prisma/client";

const email = process.argv[2];
if (!email) {
  console.error("Вкажіть email: node scripts/make-admin.mjs you@example.com");
  process.exit(1);
}

const prisma = new PrismaClient();
try {
  const user = await prisma.user.findFirst({ where: { email: { equals: email.trim(), mode: "insensitive" } } });
  if (!user) {
    console.error(`Користувача з email ${email} не знайдено. Спершу зареєструйтесь на сайті.`);
    process.exit(1);
  }
  await prisma.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });
  console.log(`Готово: ${user.name ?? user.email} тепер адміністратор. Оновіть сторінку сайту.`);
} finally {
  await prisma.$disconnect();
}
