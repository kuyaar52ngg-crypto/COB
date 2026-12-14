import { z } from "zod";
import { CAPACITY_CM3, CAPACITY_G } from "@/lib/format";

export const units = ["ящик", "десяток", "коробка", "упаковка", "пачка", "пакет", "банка", "бутылка", "яйцо"] as const;

function decimal(places: number, max: number, hint: string) {
  return z.string(hint).trim().max(20, hint).regex(new RegExp("^\\d+(?:[.,]\\d{1," + places + "})?$"), hint)
    .transform(value => {
      const [whole, fraction = ""] = value.split(/[.,]/);
      return Number(whole + fraction.padEnd(places, "0"));
    }).pipe(z.int(hint).min(1, hint).max(max, hint));
}

export const productForm = z.strictObject({
  name: z.string().trim().min(1, "Введите название.").max(100, "Не более 100 символов.")
    .regex(/^[^\p{Cc}\p{Cf}\p{Cs}]+$/u, "Уберите управляющие символы."),
  price: decimal(2, 10_000_000_000, "От 0,01 до 100 000 000 ₽, не более 2 знаков после запятой."),
  weight: decimal(3, CAPACITY_G, "От 0,001 до 4000 кг, не более 3 знаков после запятой."),
  volume: decimal(6, CAPACITY_CM3, "От 0,000001 до 16 м³, не более 6 знаков после запятой."),
  unit: z.enum(units), insideUnit: z.enum(units),
  inside: z.string().trim().regex(/^[1-9]\d{0,5}$/, "Введите целое число от 1 до 999 999.").transform(Number),
  available: z.boolean(),
});

export const newProduct = productForm.extend({ id: z.uuidv4() });
export const editProduct = productForm.extend({
  id: z.string().min(1).max(128), version: z.string().regex(/^[a-f0-9]{64}$/),
});
