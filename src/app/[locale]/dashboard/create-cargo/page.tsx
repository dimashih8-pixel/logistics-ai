"use client";
import { useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function CreateCargoPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const [formData, setFormData] = useState({
    fromCity: "",
    toCity: "",
    title: "",
    weightKg: "",
    volumeM3: "",
    lengthM: "",
    widthM: "",
    heightM: "",
    bodyType: "TENT",
    distanceKm: "",    // Добавили
    pricePerKm: "",    // Добавили
    priceOffered: "",
    loadingDate: "",
    notes: "",
    contactPhone: "",
  });
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.user?.id) return;

    // Считаем итоговую цену перед отправкой
    const calculatedPrice = Number(formData.distanceKm) * Number(formData.pricePerKm);
    
    // Формируем данные для отправки
    const dataToSend = {
      ...formData,
      priceOffered: calculatedPrice > 0 ? calculatedPrice : formData.priceOffered,
      customerId: session.user.id
    };

    const res = await fetch("/api/cargos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(dataToSend),
    });

    if (res.ok) {
      router.push("/uk/dashboard"); 
    } else {
      const data = await res.json();
      setError(data.error);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-4xl mx-auto bg-zinc-900 p-8 rounded-3xl shadow-2xl border border-zinc-800">
        <div className="flex justify-between items-center mb-8 border-b border-zinc-800 pb-4">
          <h1 className="text-3xl font-bold text-white">Створити вантаж</h1>
          <Link href="/uk/dashboard" className="text-zinc-400 hover:text-white transition">← Назад</Link>
        </div>
        
        {error && <p className="text-red-500 mb-4 text-center">{error}</p>}
        
        <form onSubmit={handleSubmit} className="space-y-8">
          
          {/* Блок 1: Маршрут */}
          <div>
            <h2 className="text-xl font-bold text-blue-400 mb-4 flex items-center gap-2">📍 Маршрут та дата</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-zinc-400 text-sm mb-2">Звідки (Місто)</label>
                <input type="text" placeholder="Київ" required onChange={(e) => setFormData({...formData, fromCity: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" />
              </div>
              <div>
                <label className="block text-zinc-400 text-sm mb-2">Куди (Місто)</label>
                <input type="text" placeholder="Полтава" required onChange={(e) => setFormData({...formData, toCity: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" />
              </div>
              <div>
                <label className="block text-zinc-400 text-sm mb-2">Дата завантаження</label>
                <input type="date" required onChange={(e) => setFormData({...formData, loadingDate: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" />
              </div>
            </div>
          </div>

          {/* Блок 2: Характеристики вантажу */}
          <div>
            <h2 className="text-xl font-bold text-blue-400 mb-4 flex items-center gap-2">📦 Характеристики вантажу</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-zinc-400 text-sm mb-2">Опис вантажу</label>
                <input type="text" placeholder="Паллети з побутовою технікою" required onChange={(e) => setFormData({...formData, title: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" />
              </div>
              <div>
                <label className="block text-zinc-400 text-sm mb-2">Потрібен транспорт</label>
                <select onChange={(e) => setFormData({...formData, bodyType: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition">
                  <option value="TENT">Тент</option>
                  <option value="ISOTHERM">Ізотерм</option>
                  <option value="REEFER">Рефрижератор</option>
                  <option value="FLATBED">Бортова</option>
                  <option value="TIPPER">Самоскид</option>
                  <option value="VAN">Фургон</option>
                  <option value="CONTAINER">Контейнеровоз</option>
                  <option value="TRAWLER">Трал</option>
                  <option value="TIMBER">Лісовоз</option>
                  <option value="GRAIN">Зерновоз</option>
                  <option value="GRAIN_TIPPER">Зерновоз-самоскид</option>
                  <option value="TANKER_GAS">Цистерна газова</option>
                  <option value="TANKER_FOOD">Цистерна харчова</option>
                  <option value="TANKER_CHEM">Цистерна хім.</option>
                  <option value="CEMENT">Цементовоз</option>
                  <option value="POULTRY">Птахівоз</option>
                  <option value="LIVESTOCK">Скотовоз</option>
                  <option value="CAR_CARRIER">Автовоз</option>
                  <option value="BUS">Автобус</option>
                  <option value="MANIPULATOR">Маніпулятор</option>
                  <option value="PLATFORM">Платформа</option>
                  <option value="OTHER">Інше</option>
                </select>
              </div>
            </div>
            
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-zinc-400 text-sm mb-2">Вага (кг)</label>
                <input type="number" placeholder="20000" required onChange={(e) => setFormData({...formData, weightKg: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" />
              </div>
              <div>
                <label className="block text-zinc-400 text-sm mb-2">Об'єм (м³)</label>
                <input type="number" placeholder="82" onChange={(e) => setFormData({...formData, volumeM3: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" />
              </div>
              <div className="col-span-2">
                 <label className="block text-zinc-400 text-sm mb-2">Габарити (Д х Ш х В) м</label>
                 <div className="flex gap-2">
                   <input type="number" step="0.1" placeholder="Д" onChange={(e) => setFormData({...formData, lengthM: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" />
                   <input type="number" step="0.1" placeholder="Ш" onChange={(e) => setFormData({...formData, widthM: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" />
                   <input type="number" step="0.1" placeholder="В" onChange={(e) => setFormData({...formData, heightM: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" />
                 </div>
              </div>
            </div>
          </div>

          {/* Блок 3: Оплата та додатково */}
          <div>
            <h2 className="text-xl font-bold text-blue-400 mb-4 flex items-center gap-2">💰 Умови та коментар</h2>
            
            {/* Автоматический расчет цены */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
              <div>
                <label className="block text-zinc-400 text-sm mb-2">Відстань (км)</label>
                <input 
                  type="number" 
                  placeholder="Наприклад: 350" 
                  onChange={(e) => setFormData({...formData, distanceKm: e.target.value})} 
                  className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" 
                />
              </div>
              <div>
                <label className="block text-zinc-400 text-sm mb-2">Ціна за 1 км (грн)</label>
                <input 
                  type="number" 
                  placeholder="Наприклад: 30" 
                  onChange={(e) => setFormData({...formData, pricePerKm: e.target.value})} 
                  className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" 
                />
              </div>
              <div>
                <label className="block text-zinc-400 text-sm mb-2 text-green-400">Розрахункова ціна (грн)</label>
                <input 
                  type="number" 
                  readOnly 
                  value={(Number(formData.distanceKm) * Number(formData.pricePerKm)) || ""} 
                  placeholder="Автоматично" 
                  className="w-full p-3 bg-zinc-800 text-green-400 font-bold rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition cursor-not-allowed" 
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-zinc-400 text-sm mb-2">Контактний телефон</label>
                <input type="tel" placeholder="+380 (99) 123-45-67" required onChange={(e) => setFormData({...formData, contactPhone: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" />
              </div>
              <div>
                <label className="block text-zinc-400 text-sm mb-2">Додаткова інформація</label>
                <input type="text" placeholder="Гідроборт, бічне завантаження..." onChange={(e) => setFormData({...formData, notes: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" />
              </div>
            </div>
          </div>
          
          <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-4 rounded-xl transition-all shadow-[0_0_20px_rgba(37,99,235,0.3)] mt-6">
            Опублікувати вантаж
          </button>
        </form>
      </div>
    </div>
  );
}