import type { Cargo } from "@/lib/contracts";
import { scaledUnits } from "./validation";

export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

// Учебная оценка, не результат обмера. Округляем каждую упаковку вверх до литра.
// При плотности 130 кг/м³ коробка 13 кг занимает в расчёте ровно 0,10 м³.
export function estimatedVolume(item: Pick<Cargo, "weightKg" | "estimate">) {
  return item.estimate?.volumeCm3 ?? Math.ceil(Number(scaledUnits(item.weightKg, 3)) / 130) * 1000;
}
