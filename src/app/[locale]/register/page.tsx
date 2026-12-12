"use client";
import { useState } from "react";
import { suggestEmailFix } from "../../../lib/emailTypos";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { PhoneInput } from "../../../components/PhoneInput";

export default function RegisterPage() {
  const router = useRouter();
  const [formData, setFormData] = useState({ name: "", email: "", password: "", phone: "", role: "CUSTOMER" });
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ email: string; sent: boolean } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...formData, privacyAccepted }),
    });

    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setDone({ email: formData.email, sent: Boolean(data.emailSent) });
    } else {
      setError(data.error || "Помилка реєстрації");
    }
  };

  if (done) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center p-4">
        <div className="bg-gray-800 p-8 rounded-2xl shadow-2xl w-full max-w-md border border-gray-700 text-center space-y-4">
          <h1 className="text-2xl font-bold text-white">Акаунт створено ✅</h1>
          {done.sent ? (
            <p className="text-gray-300">
              Ми надіслали лист на <span className="text-white font-bold">{done.email}</span>. Відкрийте його і натисніть «Підтвердити email».
              Якщо листа немає — перевірте папку «Спам».
            </p>
          ) : (
            <p className="text-yellow-400 text-sm">Лист для підтвердження email зараз не надіслано — надіслати його можна буде з кабінету.</p>
          )}
          <button onClick={() => router.push("/uk/login")} className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-2 rounded-xl">
            Увійти
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-900 flex items-center justify-center p-4">
      <div className="bg-gray-800 p-8 rounded-2xl shadow-2xl w-full max-w-md border border-gray-700">
        <h1 className="text-3xl font-bold text-white mb-6 text-center">Реєстрація</h1>
        {error && <p className="text-red-500 text-center mb-4">{error}</p>}
        
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex gap-4 mb-4">
            <label className="flex items-center text-white cursor-pointer">
              <input type="radio" name="role" value="CUSTOMER" checked={formData.role === "CUSTOMER"} onChange={(e) => setFormData({...formData, role: e.target.value})} className="mr-2" />
              Я Замовник
            </label>
            <label className="flex items-center text-white cursor-pointer">
              <input type="radio" name="role" value="CARRIER" checked={formData.role === "CARRIER"} onChange={(e) => setFormData({...formData, role: e.target.value})} className="mr-2" />
              Я Перевізник
            </label>
          </div>

          <input type="text" placeholder="Ваше ім'я" required onChange={(e) => setFormData({...formData, name: e.target.value})} className="w-full p-3 bg-gray-700 text-white rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
          <input type="email" placeholder="Email" required autoCapitalize="none" autoCorrect="off" value={formData.email} onChange={(e) => setFormData({...formData, email: e.target.value})} className="w-full p-3 bg-gray-700 text-white rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
          {suggestEmailFix(formData.email) && (
            <p className="text-yellow-400 text-sm -mt-2">
              Схоже, описка. Можливо,{" "}
              <button type="button" onClick={() => setFormData({ ...formData, email: suggestEmailFix(formData.email)! })} className="underline font-bold">
                {suggestEmailFix(formData.email)}
              </button>
              ?
            </p>
          )}
          <PhoneInput value={formData.phone} onChange={(phone) => setFormData({ ...formData, phone })} className="w-full bg-gray-700 rounded-lg focus-within:ring-2 focus-within:ring-blue-500" />
          <input type="password" placeholder="Пароль" required autoComplete="new-password" onChange={(e) => setFormData({...formData, password: e.target.value})} className="w-full p-3 bg-gray-700 text-white rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
          <p className="text-gray-400 text-xs -mt-2">Щонайменше 8 символів, літери і цифри.</p>

          <label className="flex items-start gap-2 text-sm text-gray-300 cursor-pointer">
            <input type="checkbox" required checked={privacyAccepted} onChange={(e) => setPrivacyAccepted(e.target.checked)} className="mt-1 w-4 h-4 accent-blue-600" />
            <span>
              Я погоджуюся з <Link href="/uk/terms" target="_blank" className="text-blue-400 underline">Умовами користування</Link>, <Link href="/uk/privacy" target="_blank" className="text-blue-400 underline">Політикою конфіденційності</Link> і на обробку моїх персональних даних.
            </span>
          </label>
          
          <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-lg transition">Зареєструватися</button>
        </form>

        <p className="text-gray-400 text-center mt-4">
          Вже є акаунт? <Link href="/uk/login" className="text-blue-400 hover:underline">Увійти</Link>
        </p>
      </div>
    </div>
  );
}