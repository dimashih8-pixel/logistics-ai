"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function RegisterPage() {
  const router = useRouter();
  const [formData, setFormData] = useState({ name: "", email: "", password: "", phone: "", role: "CUSTOMER" });
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(formData),
    });

    if (res.ok) {
      router.push("/uk/login");
    } else {
      const data = await res.json();
      setError(data.error);
    }
  };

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
          <input type="email" placeholder="Email" required onChange={(e) => setFormData({...formData, email: e.target.value})} className="w-full p-3 bg-gray-700 text-white rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
          <input type="tel" placeholder="Телефон" onChange={(e) => setFormData({...formData, phone: e.target.value})} className="w-full p-3 bg-gray-700 text-white rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
          <input type="password" placeholder="Пароль" required onChange={(e) => setFormData({...formData, password: e.target.value})} className="w-full p-3 bg-gray-700 text-white rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
          
          <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-lg transition">Зареєструватися</button>
        </form>

        <p className="text-gray-400 text-center mt-4">
          Вже є акаунт? <Link href="/uk/login" className="text-blue-400 hover:underline">Увійти</Link>
        </p>
      </div>
    </div>
  );
}