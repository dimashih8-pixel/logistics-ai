"use client";
import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function LoginPage() {
  const [rememberMe, setRememberMe] = useState(false);
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await signIn("credentials", {
      email,
      password,
      redirect: false,
      remember: rememberMe,
    });

    if (res?.error) {
      const code = (res as any).code;
      setError(
        code === "locked"
          ? "Забагато невдалих спроб. Вхід тимчасово заблоковано на 15 хвилин — або відновіть пароль."
          : code === "ratelimit"
          ? "Забагато спроб входу з вашої мережі. Зачекайте 15 хвилин."
          : code === "blocked"
          ? "Акаунт заблоковано адміністратором."
          : "Невірний email або пароль"
      );
    } else {
      if (rememberMe) {
        // Set a cookie or local storage to remember the user
      }
      router.push("/uk/dashboard");
    }
  };

  return (
    <div className="min-h-screen bg-gray-900 flex items-center justify-center p-4">
      <div className="bg-gray-800 p-8 rounded-2xl shadow-2xl w-full max-w-md border border-gray-700">
        <h1 className="text-3xl font-bold text-white mb-6 text-center">Вхід</h1>
        {error && <p className="text-red-500 text-center mb-4">{error}</p>}
        
        <form onSubmit={handleSubmit} className="space-y-4">
          <input type="email" placeholder="Email" required autoCapitalize="none" autoCorrect="off" autoComplete="username" onChange={(e) => setEmail(e.target.value)} className="w-full p-3 bg-gray-700 text-white rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
          <input type="password" placeholder="Пароль" required autoComplete="current-password" onChange={(e) => setPassword(e.target.value)} className="w-full p-3 bg-gray-700 text-white rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                    <div className="flex items-center gap-2 mb-4">
            <input 
              type="checkbox" 
              id="remember" 
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
            />
            <label htmlFor="remember" className="text-zinc-400 text-sm cursor-pointer select-none">
              Запам'ятати мене
            </label>
          </div>
          <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-lg transition">Увійти</button>
        </form>

        <p className="text-center mt-4">
          <Link href="/uk/forgot-password" className="text-blue-400 hover:underline text-sm">Забули пароль?</Link>
        </p>
        <p className="text-gray-400 text-center mt-2">
          Немає акаунту? <Link href="/uk/register" className="text-blue-400 hover:underline">Зареєструватися</Link>
        </p>
      </div>
    </div>
  );
}