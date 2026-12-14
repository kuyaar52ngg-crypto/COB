import { z } from "zod";
import type { ContactKind } from "@/lib/contracts";

export const MAX_QUANTITY = 999_999;
export const MAX_ITEMS = 100;
const quantityError = "Введите целое количество от 1 до 999 999.";
export const quantitySchema = z.int(quantityError).min(1, quantityError).max(MAX_QUANTITY, quantityError);

export function scaledUnits(decimal: string, places: number) {
  const [whole, fraction = ""] = decimal.split(".");
  return BigInt(whole + fraction.padEnd(places, "0"));
}

function measurement(places: 3 | 6) {
  const hint = places === 3
    ? "Укажите массу в килограммах больше нуля. Допустимы 3 знака после запятой."
    : "Укажите объём в м³ больше нуля. Допустимы 6 знаков после запятой.";
  return z.string(hint).trim().max(32, "Слишком большое число.")
    .regex(/^\d+([.,]\d+)?$/, hint)
    .transform((value, ctx) => {
      const [whole, fraction = ""] = value.split(/[.,]/);
      const decimal = [whole.replace(/^0+(?=\d)/, ""), fraction.replace(/0+$/, "")].filter(Boolean).join(".");
      const units = scaledUnits(decimal, places);
      if (fraction.length > places || units === 0n || units > 2_147_483_647n) {
        ctx.addIssue({ code: "custom", message: units > 2_147_483_647n ? "Слишком большое число." : hint });
        return z.NEVER;
      }
      return decimal;
    });
}

function textField(hint: string, limit: number) {
  return z.string(hint)
    .regex(/^[^\p{Cc}\p{Cf}\p{Cs}]*$/u, "Уберите управляющие символы.")
    .trim().min(1, hint).max(limit, "Поле слишком длинное.");
}

export const cargoEstimateSchema = z.object({
  volumeCm3: z.int().positive().max(32_000_000),
  expiresAt: z.int().positive(),
  proof: z.string().regex(/^[a-f0-9]{64}$/),
});

export const customItemSchema = z.object({
  kind: z.literal("custom"),
  name: textField("Укажите название груза.", 120),
  quantity: quantitySchema,
  weightKg: measurement(3),
  volumeM3: measurement(6).optional(),
  estimate: cargoEstimateSchema.optional(),
});

const productItemSchema = z.object({
  kind: z.literal("product"),
  productId: textField("Выберите товар из каталога.", 128),
  quantity: quantitySchema,
});

export const itemSchema = z.discriminatedUnion("kind", [productItemSchema, customItemSchema], {
  error: "Выберите товар или свой груз.",
});

export const cartSchema = z.object({
  directionId: textField("Выберите направление.", 128),
  items: z.array(itemSchema, "Проверьте состав заявки.")
    .min(1, "Добавьте товар или свой груз.").max(MAX_ITEMS, "В заявке может быть до 100 строк."),
}, "Проверьте состав заявки.");

export function normalizeContact(kind: ContactKind, value: string): string | null {
  const trimmed = value.trim();
  if (kind === "telegram") return /^@[a-z][a-z0-9_]{4,31}$/i.test(trimmed) ? trimmed.toLowerCase() : null;
  if (kind === "email") return z.email().safeParse(trimmed).success ? trimmed.toLowerCase() : null;

  const number = trimmed.replace(/[ ()-]/g, "").replace(/^8(?=\d{10}$)/, "+7");
  return /^\+(7\d{10}|[1-689]\d{7,14})$/.test(number) ? number : null;
}

const contactHints = {
  phone: "Введите номер с кодом страны или российский номер через 8.",
  telegram: "Укажите Telegram в формате @username, от 5 до 32 символов после @.",
  email: "Введите адрес электронной почты, например name@example.org.",
};

const contactFields = {
  name: textField("Укажите имя.", 100),
  contactKind: z.enum(["phone", "telegram", "email"], "Выберите способ связи."),
  contact: textField("Укажите контакт.", 254),
};

function withContact<T extends { contactKind: ContactKind; contact: string }>(data: T, ctx: z.RefinementCtx) {
  const contact = normalizeContact(data.contactKind, data.contact);
  if (!contact) {
    ctx.addIssue({ code: "custom", path: ["contact"], message: contactHints[data.contactKind] });
    return z.NEVER;
  }
  return { ...data, contact };
}

export const contactSchema = z.object(contactFields).transform(withContact);
const offerError = "Повторите расчёт, чтобы подтвердить заявку.";
export const confirmSchema = cartSchema.extend({
  ...contactFields,
  trackingToken: z.string().regex(/^[0-9a-f]{64}$/, "Повторите оформление для получения ссылки.").optional(),
  key: z.uuidv4("Повторите отправку с корректным ключом.").toLowerCase(),
  offer: z.string(offerError).regex(/^[a-f0-9]{64}\.[^\p{Cc}\p{Cf}\p{Cs}]{1,128}$/u, offerError),
}).transform(withContact);
