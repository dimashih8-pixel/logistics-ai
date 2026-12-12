/**
 * Надсилання листів через Brevo (безкоштовно до 300 листів на день, власний домен не потрібен —
 * достатньо підтвердити одну адресу відправника, наприклад свій Gmail).
 *
 * Змінні середовища:
 *   BREVO_API_KEY    — ключ API (Brevo -> SMTP & API -> API Keys)
 *   EMAIL_FROM       — адреса відправника, підтверджена в Brevo (Senders)
 *   EMAIL_FROM_NAME  — ім'я відправника (необов'язково, за замовчуванням "HAUVIX")
 *   APP_URL          — адреса сайту для посилань у листах, напр. https://logistics-ai-w5md.vercel.app
 *
 * Якщо ключа немає — лист не надсилається (і сайт чесно про це каже), а посилання пишеться в лог
 * сервера, щоб можна було перевірити роботу під час розробки.
 */

export function emailConfigured() {
  return Boolean(process.env.BREVO_API_KEY && process.env.EMAIL_FROM);
}

export function appUrl(req: Request) {
  return (process.env.APP_URL || new URL(req.url).origin).replace(/\/$/, "");
}

export async function sendEmail(to: string, subject: string, html: string, text: string) {
  if (!emailConfigured()) {
    console.warn(`[email не налаштовано] Лист для ${to}: ${subject}\n${text}`);
    return { sent: false, error: "надсилання листів ще не налаштовано" };
  }
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": process.env.BREVO_API_KEY!, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: { email: process.env.EMAIL_FROM, name: process.env.EMAIL_FROM_NAME || "HAUVIX" },
        to: [{ email: to }],
        subject,
        htmlContent: html,
        textContent: text,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error("Brevo:", res.status, body);
      // 429 / 402 або текст про ліміт/кредити — значить, закінчився безкоштовний ліміт листів
      if (res.status === 429 || res.status === 402 || /limit|credit|quota/i.test(body)) {
        await import("./alerts").then((m) => m.limitAlert("brevo", "out", `Brevo відповів ${res.status}`)).catch(() => {});
      }
      return { sent: false, error: `поштовий сервіс відповів ${res.status}` };
    }
    return { sent: true, error: null };
  } catch (e) {
    console.error("Brevo недоступний:", e);
    return { sent: false, error: "поштовий сервіс недоступний" };
  }
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(title: string, body: string, buttonText: string, link: string, footer: string) {
  return `<!doctype html><html lang="uk"><body style="margin:0;background:#f4f4f5;font-family:Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table width="480" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;padding:28px">
<tr><td style="font-size:20px;font-weight:bold;color:#111">HAU<span style="color:#2563eb">VIX</span></td></tr>
<tr><td style="padding-top:16px;font-size:18px;font-weight:bold;color:#111">${escape(title)}</td></tr>
<tr><td style="padding-top:8px;font-size:15px;color:#333;line-height:1.5">${body}</td></tr>
<tr><td style="padding:24px 0"><a href="${link}" style="background:#2563eb;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:bold;display:inline-block">${escape(buttonText)}</a></td></tr>
<tr><td style="font-size:12px;color:#777;line-height:1.5">${footer}<br>Якщо кнопка не працює, відкрийте посилання: <br><span style="word-break:break-all">${link}</span></td></tr>
</table></td></tr></table></body></html>`;
}

export function verifyEmailLetter(name: string, link: string) {
  const subject = "Підтвердіть email — HAUVIX";
  const html = layout(
    `Вітаємо, ${name}!`,
    "Щоб завершити реєстрацію, підтвердіть, що ця адреса належить вам.",
    "Підтвердити email",
    link,
    "Посилання діє 24 години. Якщо ви не реєструвалися на HAUVIX — просто проігноруйте цей лист."
  );
  const text = `Вітаємо, ${name}! Підтвердіть email: ${link}\nПосилання діє 24 години.`;
  return { subject, html, text };
}

export function resetPasswordLetter(name: string, link: string) {
  const subject = "Відновлення пароля — HAUVIX";
  const html = layout(
    "Відновлення пароля",
    `${escape(name)}, ви (або хтось інший) запросили зміну пароля. Натисніть кнопку, щоб встановити новий.`,
    "Встановити новий пароль",
    link,
    "Посилання діє 1 годину і спрацює лише один раз. Якщо ви не просили змінити пароль — нічого не робіть, ваш пароль залишиться попереднім."
  );
  const text = `Відновлення пароля: ${link}\nПосилання діє 1 годину. Якщо ви не просили — проігноруйте лист.`;
  return { subject, html, text };
}
