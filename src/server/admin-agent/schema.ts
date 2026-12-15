import "server-only";
import { z } from "zod";
import { ADMIN_AGENT_PROMPT_LIMIT } from "@/lib/admin-agent";
import { productForm, units } from "@/components/admin/product-schema";
import { flightSchema } from "@/components/dispatcher/validation";

const token = z.string().regex(/^[A-Za-z0-9_-]{1,2000}\.[a-f0-9]{64}$/, "Нужен действительный черновик.");
const field = z.string().trim().min(1).max(128).regex(/^[^\p{Cc}\p{Cf}\p{Cs}]+$/u);
const productUnit = z.enum(units);

export const rawProduct = z.strictObject({
  name: field, price: field, weight: field, volume: field, unit: productUnit, inside: field,
  insideUnit: productUnit, available: z.boolean(),
});
const rawFlight = flightSchema.strict();
const data = z.strictObject({ id: z.uuidv4(), exp: z.int().positive() });
export const signedDraft = z.discriminatedUnion("action", [
  data.extend({ action: z.literal("createFlight"), fields: rawFlight, label: z.strictObject({ name: field, district: field }) }),
  data.extend({ action: z.literal("createProduct"), fields: rawProduct }),
]);
export type SignedDraft = z.output<typeof signedDraft>;

export const proposeInput = z.union([
  z.strictObject({
    prompt: z.string().trim().min(3, "Опишите рейс или товар.").max(ADMIN_AGENT_PROMPT_LIMIT, "Не более 1200 символов.")
      .refine(value => /^[^\p{Cc}\p{Cf}\p{Cs}]*$/u.test(value.replace(/[\r\n\t]/g, "")), "Уберите управляющие символы."),
  }),
  z.strictObject({ correction: z.strictObject({ token, fields: z.union([rawFlight, rawProduct]) }) }),
]);
export const confirmInput = z.strictObject({ token });
export type ProposeInput = z.output<typeof proposeInput>;

const opt = field.nullish();
export const proposal = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("createFlight"), directionId: opt, date: opt, time: opt }),
  z.strictObject({
    action: z.literal("createProduct"), name: opt, price: opt, weight: opt, volume: opt,
    unit: productUnit.nullish(), inside: opt, insideUnit: productUnit.nullish(), available: z.boolean().nullish(),
  }),
  z.strictObject({ action: z.literal("unsupported") }),
]);
export type Proposal = z.output<typeof proposal>;

function decimal(value: number, scale: number) {
  return (value / scale).toFixed(String(scale).length - 1).replace(/\.?0+$/u, "");
}

export function canonicalProduct(values: z.output<typeof productForm>) {
  const { price, weight, volume, inside, ...fields } = values;
  return {
    ...fields, price: decimal(price, 100), weight: decimal(weight, 1000), volume: decimal(volume, 1000000),
    inside: String(inside),
  };
}
