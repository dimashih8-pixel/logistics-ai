"use client";
import { useEffect, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import Link from "next/link";
import { PhoneInput } from "../../../../components/PhoneInput";
import { InstallAppSettings } from "../../../../components/InstallApp";
import { NotificationSettings } from "../../../../components/NotificationSettings";

const input = "w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 outline-none focus:border-blue-500";
const card = "bg-zinc-900 border border-zinc-800 rounded-2xl p-6 mb-6";

function errorText(d: any, fallback: string) {
  if (d?.details && typeof d.details === "object") {
    const first = Object.values(d.details).flat()[0];
    if (first) return String(first);
  }
  return d?.error || fallback;
}

export default function SettingsPage() {
  const [me, setMe] = useState<any>(null);
  const [profile, setProfile] = useState({ name: "", phone: "" });
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", repeat: "" });
  const [msg, setMsg] = useState<{ profile?: string; password?: string; del?: string }>({});
  const [busy, setBusy] = useState("");
  const [delOpen, setDelOpen] = useState(false);
  const [delPassword, setDelPassword] = useState("");
  const { update } = useSession();

  useEffect(() => {
    fetch("/api/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((u) => {
        if (!u) return;
        setMe(u);
        setProfile({ name: u.name || "", phone: u.phone || "" });
      });
  }, []);

  const call = async (method: string, body: any) => {
    const res = await fetch("/api/me", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("profile");
    const r = await call("PATCH", { action: "profile", ...profile });
    setBusy("");
    setMsg({ profile: r.ok ? "✅ Збережено" : `⚠️ ${errorText(r.data, "Не вдалося зберегти")}` });
    // Нове ім'я одразу у верхньому меню і в кабінеті
    if (r.ok) await update().catch(() => {});
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.newPassword !== pw.repeat) return setMsg({ password: "⚠️ Нові паролі не збігаються" });
    setBusy("password");
    const r = await call("PATCH", { action: "password", currentPassword: pw.currentPassword, newPassword: pw.newPassword });
    setBusy("");
    if (!r.ok) return setMsg({ password: `⚠️ ${errorText(r.data, "Не вдалося змінити пароль")}` });
    setMsg({ password: "✅ Пароль змінено. Зараз потрібно буде увійти знову." });
    setTimeout(() => signOut({ callbackUrl: "/uk/login" }), 1800);
  };

  const deleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("del");
    const r = await call("DELETE", { password: delPassword });
    setBusy("");
    if (!r.ok) return setMsg({ del: `⚠️ ${errorText(r.data, "Не вдалося видалити акаунт")}` });
    signOut({ callbackUrl: "/uk" });
  };

  if (!me) return <div className="min-h-screen bg-zinc-950 pt-28 text-center text-zinc-400">Завантаження…</div>;

  return (
    <div className="min-h-screen bg-zinc-950 text-white pt-28 px-4 pb-16">
      <div className="max-w-2xl mx-auto">
        <Link href="/uk/dashboard" className="text-zinc-400 hover:text-white text-sm">← До кабінету</Link>
        <h1 className="text-3xl md:text-4xl font-bold mt-3 mb-8">Налаштування профілю</h1>

        <form onSubmit={saveProfile} className={card}>
          <h2 className="text-xl font-bold mb-4">Особисті дані</h2>
          <label className="block text-zinc-400 text-sm mb-1">Ім'я або назва компанії</label>
          <input className={input} value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} required maxLength={100} />
          <label className="block text-zinc-400 text-sm mb-1 mt-4">Телефон</label>
          <PhoneInput className={input} value={profile.phone || ""} onChange={(phone) => setProfile({ ...profile, phone })} />
          <p className="text-zinc-500 text-xs mt-1">Інша сторона бачить телефон лише після підтвердження замовлення.</p>
          <label className="block text-zinc-400 text-sm mb-1 mt-4">Email</label>
          <input className={`${input} opacity-60`} value={me.email} disabled />
          <p className="text-zinc-500 text-xs mt-1">Змінити email можна через підтримку: <Link href="/uk/support" className="underline">/uk/support</Link></p>
          <button disabled={busy === "profile"} className="mt-5 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 font-bold">
            {busy === "profile" ? "Зберігаємо…" : "Зберегти"}
          </button>
          {msg.profile && <p className="mt-3 text-sm">{msg.profile}</p>}
        </form>

        <form onSubmit={changePassword} className={card}>
          <h2 className="text-xl font-bold mb-4">Пароль</h2>
          <input className={input} type="password" autoComplete="current-password" placeholder="Поточний пароль" required value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
          <input className={`${input} mt-3`} type="password" autoComplete="new-password" placeholder="Новий пароль (мін. 8 символів, літери і цифри)" required value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
          <input className={`${input} mt-3`} type="password" autoComplete="new-password" placeholder="Повторіть новий пароль" required value={pw.repeat} onChange={(e) => setPw({ ...pw, repeat: e.target.value })} />
          <button disabled={busy === "password"} className="mt-5 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 font-bold">
            {busy === "password" ? "Змінюємо…" : "Змінити пароль"}
          </button>
          <p className="text-zinc-500 text-xs mt-2">Після зміни пароля вас буде виведено з усіх пристроїв.</p>
          {msg.password && <p className="mt-3 text-sm">{msg.password}</p>}
        </form>

        <NotificationSettings role={me.role} />
        <InstallAppSettings />

        <div className={`${card} border-red-900/60`}>
          <h2 className="text-xl font-bold mb-2 text-red-400">Видалити акаунт</h2>
          <p className="text-zinc-400 text-sm">
            Ваші ім'я, email, телефон, координати і підключення Telegram буде стерто, вантажі знято з біржі. Завершені замовлення і
            відгуки лишаться знеособленими («Видалений користувач»), бо вони потрібні іншій стороні угоди. Відновити акаунт буде неможливо.
          </p>
          {!delOpen ? (
            <button onClick={() => setDelOpen(true)} className="mt-4 px-5 py-2.5 rounded-xl border border-red-700 text-red-300 hover:bg-red-950 font-bold">
              Видалити акаунт…
            </button>
          ) : (
            <form onSubmit={deleteAccount} className="mt-4">
              <input className={input} type="password" autoComplete="current-password" placeholder="Введіть пароль для підтвердження" required value={delPassword} onChange={(e) => setDelPassword(e.target.value)} />
              <div className="flex flex-wrap gap-2 mt-3">
                <button disabled={busy === "del"} className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 font-bold">
                  {busy === "del" ? "Видаляємо…" : "Так, видалити назавжди"}
                </button>
                <button type="button" onClick={() => setDelOpen(false)} className="px-5 py-2.5 rounded-xl border border-zinc-700 text-zinc-300">Скасувати</button>
              </div>
            </form>
          )}
          {msg.del && <p className="mt-3 text-sm">{msg.del}</p>}
        </div>
      </div>
    </div>
  );
}
