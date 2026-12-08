/** Позначка «Зона ризику»: маршрут через зону бойових дій */
export function RiskBadge({ on, className = "" }: { on?: boolean; className?: string }) {
  if (!on) return null;
  return (
    <span
      title="Маршрут проходить через зону бойових дій. Перевізник може відмовитися до завантаження без штрафу."
      className={`inline-block align-middle px-2 py-0.5 rounded-full text-xs font-bold bg-orange-500/20 text-orange-300 border border-orange-500/40 ${className}`}
    >
      ⚠️ Зона ризику
    </span>
  );
}
