"use client";
import { useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { suggestWaitRate } from "../../../../lib/downtime";

export default function AddVehiclePage() {
  const { data: session } = useSession();
  const router = useRouter();
  const [formData, setFormData] = useState({
    type: "TENT",
    capacityKg: "",
    lengthM: "",
    widthM: "",
    heightM: "",
    volumeM3: "",
    plateNumber: "",
    currentCity: "",
    notes: "",
    hasGps: false,
    waitRatePerHour: "",
  });
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.user?.id) return;

    const res = await fetch("/api/vehicles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(formData),
    });

    if (res.ok) {
      router.push("/uk/dashboard/my-vehicles"); 
    } else {
      const data = await res.json();
      setError(data.error);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 pt-28 px-4 pb-10">
      <div className="max-w-4xl mx-auto bg-zinc-900 p-8 rounded-3xl shadow-2xl border border-zinc-800">
        <div className="flex justify-between items-center mb-8 border-b border-zinc-800 pb-4">
          <h1 className="text-3xl font-bold text-white">Додати транспорт</h1>
          <Link href="/uk/dashboard" className="text-zinc-400 hover:text-white transition">← Назад</Link>
        </div>
        
        {error && <p className="text-red-500 mb-4 text-center">{error}</p>}
        
        <form onSubmit={handleSubmit} className="space-y-8">
          
          {/* Блок 1: Основна інформація */}
          <div>
            <h2 className="text-xl font-bold text-blue-400 mb-4 flex items-center gap-2">🚚 Основна інформація</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-zinc-400 text-sm mb-2">Тип кузова</label>
                <select onChange={(e) => setFormData({...formData, type: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition">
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
              <div>
                <label className="block text-zinc-400 text-sm mb-2">Номерний знак</label>
                <input type="text" placeholder="AA 1234 BB" onChange={(e) => setFormData({...formData, plateNumber: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" />
              </div>
              <div>
                <label className="block text-zinc-400 text-sm mb-2">Поточне місто</label>
                <input type="text" placeholder="Київ" onChange={(e) => setFormData({...formData, currentCity: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" />
              </div>
            </div>
          </div>

          {/* Блок 2: Характеристики */}
          <div>
            <h2 className="text-xl font-bold text-blue-400 mb-4 flex items-center gap-2">📏 Характеристики транспортного засобу</h2>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-4">
              <div>
                <label className="block text-zinc-400 text-sm mb-2">Вантажопідйомність (кг)</label>
                <input type="number" placeholder="20000" required onChange={(e) => setFormData({...formData, capacityKg: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" />
                <p className="text-zinc-500 text-xs mt-1">У кілограмах: 20 т = 20000 кг.</p>
                {Number(formData.capacityKg) > 0 && Number(formData.capacityKg) < 100 && (
                  <p className="text-yellow-400 text-xs mt-1">
                    {formData.capacityKg} кг — це дуже мало. Можливо, ви мали на увазі {Number(formData.capacityKg) * 1000} кг ({formData.capacityKg} т)?
                  </p>
                )}
              </div>
              <div>
                <label className="block text-zinc-400 text-sm mb-2">Ставка простою (грн/год)</label>
                <input
                  type="number"
                  min="0"
                  placeholder={formData.capacityKg ? String(suggestWaitRate(Number(formData.capacityKg))) : "500"}
                  value={formData.waitRatePerHour}
                  onChange={(e) => setFormData({ ...formData, waitRatePerHour: e.target.value })}
                  className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition"
                />
                <p className="text-zinc-500 text-xs mt-1">
                  Скільки коштує година очікування на завантаженні чи розвантаженні. Перша година безкоштовна, далі — кожна розпочата година.
                  Замовник бачить ставку у вашій пропозиції. Порожньо — простій не оплачується.
                </p>
              </div>
              <div>
                <label className="block text-zinc-400 text-sm mb-2">Об'єм (м³)</label>
                <input type="number" placeholder="82" onChange={(e) => setFormData({...formData, volumeM3: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" />
              </div>
            </div>
            
            <div className="grid grid-cols-3 gap-4">
               <div>
                  <label className="block text-zinc-400 text-sm mb-2">Довжина (м)</label>
                  <input type="number" step="0.1" placeholder="13.6" onChange={(e) => setFormData({...formData, lengthM: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" />
               </div>
               <div>
                  <label className="block text-zinc-400 text-sm mb-2">Ширина (м)</label>
                  <input type="number" step="0.1" placeholder="2.4" onChange={(e) => setFormData({...formData, widthM: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" />
               </div>
               <div>
                  <label className="block text-zinc-400 text-sm mb-2">Висота (м)</label>
                  <input type="number" step="0.1" placeholder="2.7" onChange={(e) => setFormData({...formData, heightM: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" />
               </div>
            </div>
          </div>

          {/* Блок 3: Додатково */}
          <div>
            <h2 className="text-xl font-bold text-blue-400 mb-4 flex items-center gap-2">⚙️ Додатково</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-zinc-400 text-sm mb-2">Коментар (особливості)</label>
                <input type="text" placeholder="Наприклад: гідроборт, бічне завантаження..." onChange={(e) => setFormData({...formData, notes: e.target.value})} className="w-full p-3 bg-zinc-800 text-white rounded-xl border border-zinc-700 focus:border-blue-500 outline-none transition" />
              </div>
              
              <div className="flex items-center gap-3 bg-zinc-800 p-3 rounded-xl border border-zinc-700 mt-6">
                <input type="checkbox" id="gps" checked={formData.hasGps} onChange={(e) => setFormData({...formData, hasGps: e.target.checked})} className="w-5 h-5 accent-blue-600 rounded cursor-pointer" />
                <label htmlFor="gps" className="text-white cursor-pointer select-none">Наявність GPS-трекера для відстеження</label>
              </div>
            </div>
          </div>
          
          <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-4 rounded-xl transition-all shadow-[0_0_20px_rgba(37,99,235,0.3)] mt-6">
            Зберегти машину
          </button>
        </form>
      </div>
    </div>
  );
}