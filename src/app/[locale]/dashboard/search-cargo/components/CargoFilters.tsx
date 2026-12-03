"use client";

export type CargoFilterState = {
  fromCity: string;
  toCity: string;
  bodyType: string;
  weightMin: string;
  weightMax: string;
  volumeMin: string;
  volumeMax: string;
};

type Props = {
  filters: CargoFilterState;
  onChange: (filters: CargoFilterState) => void;
};

const BODY_TYPES = [
  { value: "", label: "Будь-який" },
  { value: "TENT", label: "Тент" },
  { value: "REEFER", label: "Рефрижератор" },
  { value: "ISOTHERM", label: "Ізотерм" },
  { value: "VAN", label: "Фургон" },
  { value: "FLATBED", label: "Бортова" },
  { value: "TIPPER", label: "Самосвал" },
];

export function CargoFilters({ filters, onChange }: Props) {
  const update = (key: keyof CargoFilterState, value: string) => {
    onChange({ ...filters, [key]: value });
  };

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 mb-8">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Маршрут */}
        <div className="lg:col-span-2 grid grid-cols-2 gap-3">
          <div>
            <label className="block text-zinc-400 text-xs mb-1">Звідки</label>
            <input
              type="text"
              placeholder="Київ"
              value={filters.fromCity}
              onChange={(e) => update("fromCity", e.target.value)}
              className="w-full p-2.5 bg-zinc-800 text-white rounded-lg text-sm border border-zinc-700 focus:ring-1 focus:ring-zinc-500 outline-none"
            />
          </div>
          <div>
            <label className="block text-zinc-400 text-xs mb-1">Куди</label>
            <input
              type="text"
              placeholder="Полтава"
              value={filters.toCity}
              onChange={(e) => update("toCity", e.target.value)}
              className="w-full p-2.5 bg-zinc-800 text-white rounded-lg text-sm border border-zinc-700 focus:ring-1 focus:ring-zinc-500 outline-none"
            />
          </div>
        </div>

        {/* Тип кузова */}
        <div>
          <label className="block text-zinc-400 text-xs mb-1">Тип кузова</label>
          <select
            value={filters.bodyType}
            onChange={(e) => update("bodyType", e.target.value)}
            className="w-full p-2.5 bg-zinc-800 text-white rounded-lg text-sm border border-zinc-700 focus:ring-1 focus:ring-zinc-500 outline-none"
          >
            {BODY_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
        </div>

        {/* Вес */}
        <div>
          <label className="block text-zinc-400 text-xs mb-1">Вага (кг)</label>
          <div className="flex gap-2">
            <input
              type="number"
              placeholder="від"
              value={filters.weightMin}
              onChange={(e) => update("weightMin", e.target.value)}
              className="w-full p-2.5 bg-zinc-800 text-white rounded-lg text-sm border border-zinc-700 focus:ring-1 focus:ring-zinc-500 outline-none"
            />
            <input
              type="number"
              placeholder="до"
              value={filters.weightMax}
              onChange={(e) => update("weightMax", e.target.value)}
              className="w-full p-2.5 bg-zinc-800 text-white rounded-lg text-sm border border-zinc-700 focus:ring-1 focus:ring-zinc-500 outline-none"
            />
          </div>
        </div>

        {/* Об'єм */}
        <div>
          <label className="block text-zinc-400 text-xs mb-1">Об'єм (м³)</label>
          <div className="flex gap-2">
            <input
              type="number"
              placeholder="від"
              value={filters.volumeMin}
              onChange={(e) => update("volumeMin", e.target.value)}
              className="w-full p-2.5 bg-zinc-800 text-white rounded-lg text-sm border border-zinc-700 focus:ring-1 focus:ring-zinc-500 outline-none"
            />
            <input
              type="number"
              placeholder="до"
              value={filters.volumeMax}
              onChange={(e) => update("volumeMax", e.target.value)}
              className="w-full p-2.5 bg-zinc-800 text-white rounded-lg text-sm border border-zinc-700 focus:ring-1 focus:ring-zinc-500 outline-none"
            />
          </div>
        </div>
      </div>
    </div>
  );
}