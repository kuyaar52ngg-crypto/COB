import { z } from "zod";
import { loginSchema } from "@/components/dispatcher/validation";

const profile = z.strictObject({
  name: z.string("Введите имя.").trim().min(1, "Введите имя.").max(100, "Не более 100 символов.")
    .regex(/^[^\p{Cc}\p{Cf}]+$/u, "Проверьте имя."),
  email: z.string("Введите почту.").trim().toLowerCase().max(128, "Не более 128 символов.")
    .pipe(z.email("Введите почту в формате name@example.ru.")),
});

export const registrationSchema = profile.extend({
  password: loginSchema.shape.password.refine(value => value.trim().length >= 8, "Минимум 8 символов без пробелов по краям."),
});
export const profileSchema = profile.extend({ password: z.string().max(1024, "Слишком длинный пароль.").optional() });
