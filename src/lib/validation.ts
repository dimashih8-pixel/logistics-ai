import { z } from "zod";
import { BodyType } from "@prisma/client";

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

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email("невірний email"),
  password: z.string().min(6, "мінімум 6 символів").max(200),
  name: z.string().trim().min(1, "обов'язкове поле").max(100),
  phone: optionalText(30),
  // Только эти две роли можно выбрать при регистрации. ADMIN — никогда.
  role: z.enum(["CUSTOMER", "CARRIER"]).default("CUSTOMER"),
});

export const cargoCreateSchema = z.object({
  fromCity: z.string().trim().min(1, "обов'язкове поле").max(100),
  toCity: z.string().trim().min(1, "обов'язкове поле").max(100),
  title: z.string().trim().min(1, "обов'язкове поле").max(200),
  weightKg: z.coerce.number().int("ціле число").positive("має бути більше 0").max(200_000),
  volumeM3: optionalNumber,
  lengthM: optionalNumber,
  widthM: optionalNumber,
  heightM: optionalNumber,
  bodyType: z.nativeEnum(BodyType),
  distanceKm: optionalNumber,
  pricePerKm: optionalNumber,
  priceOffered: optionalNumber,
  loadingDate: z.coerce.date({ invalid_type_error: "невірна дата" }),
  notes: optionalText(2000),
  contactPhone: optionalText(30),
});

export const vehicleCreateSchema = z.object({
  type: z.nativeEnum(BodyType),
  capacityKg: z.coerce.number().int("ціле число").positive("має бути більше 0").max(200_000),
  lengthM: optionalNumber,
  widthM: optionalNumber,
  heightM: optionalNumber,
  volumeM3: optionalNumber,
  plateNumber: optionalText(20),
  currentCity: optionalText(100),
  notes: optionalText(2000),
  // z.coerce.boolean() превратил бы строку "false" в true — поэтому явно
  hasGps: z.preprocess((v) => v === true || v === "true" || v === "on", z.boolean()),
});

export const vehicleStatusSchema = z.object({
  vehicleId: z.string().min(1),
  status: z.enum(["ACTIVE", "IN_REPAIR"]),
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
  status: z.enum(["IN_TRANSIT", "DELIVERED", "COMPLETED"]),
});
