// Оновлює структуру бази (нові поля/таблиці) під час збірки на Vercel.
// Лише додавання: якщо зміна могла б видалити дані, prisma зупиниться з помилкою
// і збірка не пройде — робочий сайт залишиться на попередній версії.
// У GitHub Actions (перевірка коду) бази немає, тому там крок пропускається.
import { execSync } from "node:child_process";

if (!process.env.VERCEL) {
  console.log("db-push: не Vercel — пропускаю");
  process.exit(0);
}
execSync("npx prisma db push --skip-generate", { stdio: "inherit" });
