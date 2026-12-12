import { z } from "zod";
import { BodyType, CargoCategory, CargoMode } from "@prisma/client";
import { normalizeUaPhone } from "./phone";

// Пустая строка из формы -> undefined, иначе число
const optionalNumber = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
  z.number().finite().positive().optional()
);

const optionalText = (max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().max(max).optional()
  );

// Телефон: лише український, зберігаємо як +380XXXXXXXXX
const phoneMsg = "номер має бути +380 і 9 цифр";
export const optionalUaPhone = z.preprocess(
  (v) => (typeof v === "string" && v.replace(/\D/g, "").replace(/^380$/, "") === "" ? undefined : v),
  z.string().optional().transform((v, ctx) => {
    if (v === undefined) return undefined;
    const n = normalizeUaPhone(v);
    if (!n) ctx.addIssue({ code: z.ZodIssueCode.custom, message: phoneMsg });
    return n ?? undefined;
  })
);
export const requiredUaPhone = z.string({ required_error: "вкажіть телефон" }).transform((v, ctx) => {
  const n = normalizeUaPhone(v);
  if (!n) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: v.replace(/\D/g, "").length < 5 ? "вкажіть телефон" : phoneMsg });
    return z.NEVER;
  }
  return n;
});

// Пароль: щонайменше 8 символів, літери і цифри
export const passwordSchema = z
  .string()
  .min(8, "мінімум 8 символів")
  .max(200)
  .refine((p) => /[A-Za-zА-Яа-яІіЇїЄєҐґ]/.test(p) && /\d/.test(p), "пароль має містити літери і цифри");

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email("невірний email"),
  password: passwordSchema,
  privacyAccepted: z.literal(true, { errorMap: () => ({ message: "потрібна згода з Політикою конфіденційності" }) }),
  name: z.string().trim().min(1, "обов'язкове поле").max(100),
  phone: optionalUaPhone,
  // Только эти две роли можно выбрать при регистрации. ADMIN — никогда.
  role: z.enum(["CUSTOMER", "CARRIER"]).default("CUSTOMER"),
});

// Температура может быть отрицательной (заморозка), поэтому не optionalNumber
const optionalTemp = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
  z.number().finite().min(-40).max(40).optional()
);

export const cargoCreateSchema = z
  .object({
    fromCity: z.string().trim().min(1, "обов'язкове поле").max(100),
    toCity: z.string().trim().min(1, "обов'язкове поле").max(100),
    fromAddress: z.string().trim().min(2, "вкажіть адресу завантаження").max(200),
    toAddress: z.string().trim().min(2, "вкажіть адресу розвантаження").max(200),
    title: z.string().trim().min(1, "обов'язкове поле").max(200),
    category: z.nativeEnum(CargoCategory).default("GENERAL"),
    weightKg: z.coerce.number().int("ціле число").positive("має бути більше 0").max(200_000),
    volumeM3: optionalNumber,
    lengthM: optionalNumber,
    widthM: optionalNumber,
    heightM: optionalNumber,
    pallets: z.preprocess(
      (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
      z.number().int("ціле число").positive().max(100).optional()
    ),
    tempMin: optionalTemp,
    tempMax: optionalTemp,
    requirements: optionalText(1000),
    bodyType: z.nativeEnum(BodyType),
    mode: z.nativeEnum(CargoMode).default("QUICK"),
    distanceKm: optionalNumber,
    pricePerKm: optionalNumber,
    priceOffered: z.coerce.number({ invalid_type_error: "вкажіть ціну" }).positive("вкажіть ціну").max(100_000_000),
    loadingDate: z.coerce.date({ invalid_type_error: "невірна дата" }),
    notes: optionalText(2000),
    contactPhone: requiredUaPhone,
    riskZone: z.boolean().optional(),
  })
  .refine((d) => d.tempMin === undefined || d.tempMax === undefined || d.tempMin <= d.tempMax, {
    message: "мінімальна температура більша за максимальну",
    path: ["tempMin"],
  })
  // Небезпечні вантажі без документів не возять — швидкий режим для них заборонено
  .refine((d) => !(d.category === "DANGEROUS" && d.mode === "QUICK"), {
    message: "для небезпечного вантажу потрібне оформлення з документами",
    path: ["mode"],
  });

export const vehicleCreateSchema = z.object({
  type: z.nativeEnum(BodyType),
  // Менше 100 — це точно тонни (вантажівок на 5 кг не буває), переводимо в кг
  capacityKg: z.coerce
    .number()
    .positive("має бути більше 0")
    .transform((n) => Math.round(n < 100 ? n * 1000 : n))
    .pipe(z.number().max(200_000)),
  lengthM: optionalNumber,
  widthM: optionalNumber,
  heightM: optionalNumber,
  volumeM3: optionalNumber,
  plateNumber: optionalText(20),
  currentCity: optionalText(100),
  notes: optionalText(2000),
  // Ставка простою, грн/год (перша година безкоштовна). Порожньо — простій не оплачується
  waitRatePerHour: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
    z.number().int("ціле число").min(0).max(100_000).optional()
  ),
  // z.coerce.boolean() превратил бы строку "false" в true — поэтому явно
  hasGps: z.preprocess((v) => v === true || v === "true" || v === "on", z.boolean()),
});

export const vehicleStatusSchema = z.object({
  vehicleId: z.string().min(1),
  status: z.enum(["ACTIVE", "IN_REPAIR"]),
});

// Де зараз машина — потрібно AI-диспетчеру для пошуку за радіусом
export const vehicleLocationSchema = z.object({
  vehicleId: z.string().min(1),
  currentCity: z.string().trim().min(2, "вкажіть місто або село").max(100),
});

export const offerCreateSchema = z.object({
  cargoId: z.string().min(1),
  vehicleId: z.string().min(1, "оберіть машину"),
  price: z.coerce.number().int("ціле число").positive("має бути більше 0").max(100_000_000),
});

export const orderCreateSchema = z.object({
  offerId: z.string().min(1),
});

export const orderStatusSchema = z.object({
  status: z.enum(["ARRIVED_LOADING", "LOADED", "IN_TRANSIT", "ARRIVED_UNLOADING", "DELIVERED", "COMPLETED"]),
  note: optionalText(500),
});

export const orderRespondSchema = z.object({
  accept: z.boolean(),
  note: optionalText(500),
});

export const messageSchema = z.object({
  text: z.string().trim().min(1, "порожнє повідомлення").max(2000),
});

// GPS водія
export const locationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().nonnegative().max(100_000).optional(),
});

export const gpsSettingsSchema = z.object({
  gpsEnabled: z.boolean().optional(),
  activeVehicleId: z.string().min(1).nullable().optional(),
});

export const reviewSchema = z.object({
  rating: z.coerce.number().int().min(1, "оцінка від 1 до 5").max(5, "оцінка від 1 до 5"),
  text: optionalText(1000),
});

export const complaintSchema = z.object({
  type: z.enum(["ORDER_ISSUE", "FRAUD", "OTHER"]),
  text: z.string().trim().min(10, "опишіть проблему (мінімум 10 символів)").max(2000),
  orderId: z.string().min(1).optional(),
  targetUserId: z.string().min(1).optional(),
});

export const disputeSchema = z.object({
  text: z.string().trim().min(10, "поясніть, чому відгук несправедливий (мінімум 10 символів)").max(2000),
});

export const vehicleWaitRateSchema = z.object({
  vehicleId: z.string().min(1),
  waitRatePerHour: z.number().int("ціле число").min(0).max(100_000).nullable(),
});

export const emailOnlySchema = z.object({ email: z.string().trim().toLowerCase().email("невірний email") });
export const tokenSchema = z.object({ token: z.string().min(20, "невірне посилання").max(200) });
export const resetPasswordSchema = z.object({
  token: z.string().min(20, "невірне посилання").max(200),
  password: passwordSchema,
});

export const incidentSchema = z.object({
  reason: z.string().min(1).max(40),
  cancel: z.boolean().optional(),
  text: z.string().trim().min(5, "опишіть ситуацію (щонайменше 5 символів)").max(1000),
});

export const incidentRespondSchema = z.object({
  accept: z.boolean(),
  text: optionalText(1000),
});
