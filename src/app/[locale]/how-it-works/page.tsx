import Link from "next/link";

export const metadata = {
  title: "Як це працює — LOGISTICS AI",
  description: "Українська вантажна біржа з ШІ-диспетчером: вантажі самі приходять водіям у Telegram, замовники розміщують вантаж одним повідомленням.",
};

const BOT = "logistics_ai_ua_bot";

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-4">
      <div className="shrink-0 w-10 h-10 rounded-full bg-blue-600 text-white font-black flex items-center justify-center">{n}</div>
      <div>
        <p className="text-white font-bold text-lg">{title}</p>
        <div className="text-zinc-400 mt-1">{children}</div>
      </div>
    </div>
  );
}

function Example({ children }: { children: React.ReactNode }) {
  return <p className="mt-2 inline-block bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2 text-zinc-200 text-sm">💬 {children}</p>;
}

function Faq({ q, children }: { q: string; children: React.ReactNode }) {
  return (
    <details className="group bg-zinc-900 border border-zinc-800 rounded-2xl p-5 open:border-zinc-600">
      <summary className="cursor-pointer list-none flex justify-between items-center text-white font-bold">
        {q}
        <span className="text-zinc-500 group-open:rotate-45 transition text-2xl leading-none">+</span>
      </summary>
      <div className="text-zinc-400 mt-3 leading-relaxed">{children}</div>
    </details>
  );
}

export default function HowItWorksPage() {
  return (
    <main className="min-h-screen bg-zinc-950 text-white pt-28 px-4 pb-20">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-4xl md:text-6xl font-black tracking-tight">
          Як працює <span className="text-blue-500">LOGISTICS AI</span>
        </h1>
        <p className="text-zinc-300 text-lg md:text-xl mt-4 max-w-2xl">
          Біржа, де не треба цілодобово сидіти й ловити вантажі. ШІ-диспетчер сам зводить вантаж і найближчу підходящу машину —
          а сповіщення приходять у Telegram.
        </p>
        <div className="flex flex-wrap gap-3 mt-6">
          <a href="#drivers" className="px-5 py-3 rounded-xl bg-white/10 border border-white/20 hover:bg-white/20 font-bold transition">🚚 Я водій / перевізник</a>
          <a href="#customers" className="px-5 py-3 rounded-xl bg-white/10 border border-white/20 hover:bg-white/20 font-bold transition">📦 Я замовник</a>
        </div>

        {/* Водіям */}
        <section id="drivers" className="mt-16 scroll-mt-28">
          <h2 className="text-2xl md:text-4xl font-bold mb-8">🚚 Водіям і перевізникам</h2>
          <div className="space-y-8">
            <Step n={1} title="Зареєструйтесь і додайте машину">
              Тип кузова, вантажопідйомність у тоннах, місто, де стоїте. Можна кілька машин.
            </Step>
            <Step n={2} title="Підключіть Telegram">
              У кабінеті натисніть «Підключити Telegram» → у боті натисніть Start. Готово — більше нічого налаштовувати не треба.
            </Step>
            <Step n={3} title="Скажіть боту, де ви — текстом або голосом">
              Бот сам підбере вантажі поруч: спершу в радіусі 50 км, потім ширше. Враховує кузов, тоннаж, дату і напрямок.
              <br />
              <Example>я в Полтаві, тент 20 т, вільний завтра, в бік Києва</Example>
            </Step>
            <Step n={4} title="Тисніть «✅ Взяти»">
              Пропозиція одразу йде замовнику за його ціною. Хочете іншу ціну — відкрийте вантаж на сайті й запропонуйте свою.
            </Step>
            <Step n={5} title="Вас обрали — підтвердіть і їдьте">
              Прийде сповіщення «🎉 Вас обрали». Підтверджуєте на сайті — відкриваються контакти, чат із замовником і етапи рейсу.
            </Step>
          </div>
          <p className="mt-8 text-zinc-400">
            Поки ви <b className="text-white">онлайн</b>, нові вантажі поруч приходять самі. Пауза — команда <code className="text-blue-300">/offline</code> у боті, повернутися — <code className="text-blue-300">/online</code>.
          </p>
        </section>

        {/* Замовникам */}
        <section id="customers" className="mt-20 scroll-mt-28">
          <h2 className="text-2xl md:text-4xl font-bold mb-8">📦 Замовникам</h2>
          <div className="space-y-8">
            <Step n={1} title="Опишіть вантаж як у месенджері">
              ШІ-диспетчер сам заповнить заявку, порахує відстань по дорозі й підкаже ринкову ціну. Вам лишається перевірити й опублікувати.
              <br />
              <Example>Полтава — Харків, завтра, 5 т ТНП на палетах, тент, тел 099…</Example>
            </Step>
            <Step n={2} title="Система сама знаходить машини">
              Вантаж одразу надсилається перевізникам з підходящими машинами поруч. Якщо відгуків немає — радіус пошуку поступово розширюється.
            </Step>
            <Step n={3} title="Порівняйте пропозиції">
              Ціна, рейтинг і відгуки перевізника, скільки кілометрів машина від місця завантаження і коли приїде.
            </Step>
            <Step n={4} title="Оберіть перевізника і стежте за рейсом">
              Етапи перевезення, чат, облік простою, а якщо водій увімкнув геолокацію — де зараз машина.
            </Step>
          </div>
          <p className="mt-8 text-zinc-400">Підключіть Telegram у кабінеті — пропозиції перевізників приходитимуть одразу туди.</p>
        </section>

        {/* Питання */}
        <section className="mt-20">
          <h2 className="text-2xl md:text-4xl font-bold mb-6">Часті питання</h2>
          <div className="space-y-3">
            <Faq q="Скільки це коштує?">
              Зараз користування безкоштовне — і для водіїв, і для замовників.
            </Faq>
            <Faq q="Чому вантажі не приходять мені в Telegram?">
              Перевірте: ви «онлайн» (на сайті або <code>/online</code> у боті); є вільна машина з потрібним типом кузова; вантажопідйомність машини
              не менша за вагу вантажу; Telegram підключено саме в акаунті перевізника. Власні вантажі собі не надсилаються.
            </Faq>
            <Faq q="Чи бачать інші мій телефон?">
              Ні. Телефон відкривається лише іншій стороні після того, як ви домовились і замовлення підтверджене.
            </Faq>
            <Faq q="Навіщо геолокація і чи обов'язкова вона?">
              Не обов'язкова. Вона допомагає надсилати вантажі саме поруч з вами і показує замовнику, де машина під час його рейсу.
              Вмикається і вимикається в кабінеті.
            </Faq>
            <Faq q="Як зв'язатися з підтримкою?">
              Пишіть на <a href="mailto:dimashih8@gmail.com" className="text-blue-400 hover:underline">dimashih8@gmail.com</a> — відповімо якнайшвидше.
            </Faq>
            <Faq q="Що робить ШІ з моїми повідомленнями?">
              Лише витягує з тексту чи голосового дані вантажу або машини (міста, тоннаж, кузов, дату), щоб заповнити форму чи знайти вантажі.
              Детальніше — у <Link href="/uk/privacy" className="text-blue-400 hover:underline">політиці конфіденційності</Link>.
            </Faq>
          </div>
        </section>

        {/* Заклик */}
        <section className="mt-20 text-center bg-gradient-to-br from-blue-700/40 to-zinc-900 border border-blue-500/30 rounded-3xl p-8 md:p-12">
          <h2 className="text-2xl md:text-4xl font-bold">Спробуйте — це безкоштовно</h2>
          <p className="text-zinc-300 mt-3">Реєстрація займає хвилину.</p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center mt-6">
            <Link href="/uk/register" className="px-8 py-4 bg-blue-600 hover:bg-blue-700 rounded-xl font-bold text-lg transition">Зареєструватися</Link>
            <a href={`https://t.me/${BOT}`} className="px-8 py-4 bg-sky-500 hover:bg-sky-600 rounded-xl font-bold text-lg transition">✈️ Відкрити бота</a>
          </div>
        </section>
      </div>
    </main>
  );
}
