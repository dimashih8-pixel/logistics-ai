import Link from "next/link";

export const metadata = { title: "Підтримка — LOGISTICS AI" };

const EMAIL = "dimashih8@gmail.com";

export default function SupportPage() {
  return (
    <main className="min-h-screen bg-zinc-950 text-white pt-28 px-4 pb-16">
      <div className="max-w-xl mx-auto text-center">
        <h1 className="text-3xl md:text-4xl font-bold">Підтримка</h1>
        <p className="text-zinc-300 mt-4">
          Щось не працює або є питання? Напишіть нам — опишіть, що сталося, і вкажіть email, на який зареєстровано акаунт.
        </p>
        <a
          href={`mailto:${EMAIL}?subject=${encodeURIComponent("LOGISTICS AI — підтримка")}`}
          className="inline-block mt-6 px-8 py-4 bg-blue-600 hover:bg-blue-700 rounded-xl font-bold text-lg transition"
        >
          ✉️ Написати на {EMAIL}
        </a>
        <p className="text-zinc-500 mt-8 text-sm">
          Багато відповідей уже є на сторінці{" "}
          <Link href="/uk/how-it-works" className="text-blue-400 hover:underline">«Як це працює»</Link>.
        </p>
      </div>
    </main>
  );
}
