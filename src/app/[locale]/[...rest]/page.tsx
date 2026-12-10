import { notFound } from "next/navigation";

// Будь-яка невідома адреса — на сторінку 404 у стилі сайту
export default function CatchAll() {
  notFound();
}
