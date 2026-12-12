"use client";
import { UA_PREFIX, localPart } from "../lib/phone";

/**
 * Поле телефону з незмінним +380 на початку: користувач вводить лише 9 цифр.
 * Наверх віддає повний номер +380XXXXXXXXX (або порожній рядок, якщо нічого не введено).
 * Вставлений номер у будь-якому вигляді (0991234567, +380 99 …) розбирається сам.
 */
export function PhoneInput({
  value,
  onChange,
  className = "",
  required,
}: {
  value: string;
  onChange: (full: string) => void;
  className?: string;
  required?: boolean;
}) {
  const local = localPart(value);
  return (
    <div className={`flex items-stretch overflow-hidden focus-within:border-blue-500 ${className}`} style={{ padding: 0 }}>
      <span className="flex items-center pl-3 pr-1 text-zinc-300 font-semibold select-none">{UA_PREFIX}</span>
      <input
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        required={required}
        placeholder="99 123 45 67"
        pattern="\d{9}"
        title="9 цифр після +380"
        value={local}
        onChange={(e) => {
          const d = localPart(e.target.value);
          onChange(d ? `${UA_PREFIX}${d}` : "");
        }}
        className="flex-1 min-w-0 bg-transparent text-white outline-none py-3 pr-3"
      />
    </div>
  );
}
