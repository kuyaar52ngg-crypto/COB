import { z } from "zod";
import { normalizeName } from "@/lib/format";

export const loginSchema = z.object({
  login: z.string().trim().min(1, "Введите логин.").max(128, "Слишком длинный логин.").regex(/^[^\p{Cc}]+$/u, "Проверьте логин."),
  password: z.string().min(1, "Введите пароль.").max(1024, "Слишком длинный пароль."),
});

const page = z.string().regex(/^[1-9]\d{0,7}$/, "Проверьте номер страницы.").default("1").transform(Number);
export const pageQuery = z.strictObject({ page });

const date = z.iso.date("Укажите существующую дату.").refine(day => day >= "0001-01-01", "Проверьте год.");
const directionId = z.string("Выберите направление.").min(1, "Выберите направление.")
  .max(128, "Проверьте направление.").regex(/^[^\p{Cc}]+$/u, "Проверьте направление.");
export const filtersSchema = z.strictObject({
  directionId: z.union([z.literal(""), directionId]),
  date: z.union([z.literal(""), date]),
});
export const flightQuery = pageQuery.extend(filtersSchema.partial().shape);
export const flightSchema = z.strictObject({
  directionId, date, time: z.string("Укажите время.").regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Укажите время в формате ЧЧ:ММ."),
});

function coordinate(max: number) {
  const hint = `Введите число от −${max} до ${max}.`;
  return z.union([z.number(), z.string().trim().regex(/^-?\d+(?:[.,]\d+)?$/)
    .transform(value => Number(value.replace(",", ".")))], hint)
    .pipe(z.number(hint).min(-max, hint).max(max, hint));
}

const title = z.string("Введите название.").regex(/^[^\p{Cc}\p{Cf}]*$/u, "Уберите управляющие символы.")
  .trim().min(1, "Введите название.").max(100, "Не более 100 символов.")
  .transform(value => value.replace(/\s+/gu, " "));
export const directionSchema = z.strictObject({
  name: title.refine(name => normalizeName(name) !== "якутск", "Якутск уже выбран пунктом отправления."),
  district: title,
  lat: coordinate(90), lng: coordinate(180),
});
export const visibilitySchema = z.strictObject({ active: z.boolean("Выберите видимость направления.") });
