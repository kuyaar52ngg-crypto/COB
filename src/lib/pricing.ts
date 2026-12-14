import { z } from "zod";
import type { Totals } from "./contracts";
import { CAPACITY_CM3, CAPACITY_G } from "./format";

export type Tariff = {
  distanceKm: number;
  fuelPriceKop: number;
  consumptionCentiL: number;
};
export type DeliveryTariff = Tariff & { enabled: boolean; revision: number };
export type TariffSnapshot = Tariff & { fuelKop: number };
export type DeliveryRoute = {
  id: string; name: string; district: string; active: boolean; tariff: DeliveryTariff | null;
};

const hundredths = (max: number, message: string) => z.string(message).trim()
  .regex(/^\d{1,5}([.,]\d{1,2})?$/, message)
  .transform(input => {
    const [whole, fraction = ""] = input.split(/[.,]/);
    return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  }).pipe(z.int(message).min(1, message).max(max, message));

const kmHint = "Введите целое число от 1 до 50 000 км.";
export const tariffSchema = z.strictObject({
  directionId: z.string().min(1).max(128),
  revision: z.int().min(0).max(2_147_483_646),
  enabled: z.boolean(),
  distanceKm: z.string(kmHint).trim().regex(/^\d{1,5}$/, kmHint)
    .transform(Number).pipe(z.int(kmHint).min(1, kmHint).max(50_000, kmHint)),
  fuelPrice: hundredths(1_000_000, "Введите цену от 0,01 до 10 000 ₽/л, не больше двух знаков после запятой."),
  consumption: hundredths(50_000, "Введите расход от 0,01 до 500 л/100 км, не больше двух знаков после запятой."),
}).transform(({ fuelPrice, consumption, ...rest }) => ({
  ...rest, fuelPriceKop: fuelPrice, consumptionCentiL: consumption,
}));

// Сначала считаем долю заявки, только потом округляем её до копейки, 0,5 вверх.
// 100 км × 100 сотых долей литра. Не округляем стоимость всего рейса заранее.
export function fuelCost(tariff: Tariff, amount = 1, capacity = 1) {
  const numerator = BigInt(tariff.distanceKm) * BigInt(tariff.fuelPriceKop)
    * BigInt(tariff.consumptionCentiL) * BigInt(amount);
  const denominator = 10_000n * BigInt(capacity);
  return (numerator + denominator / 2n) / denominator;
}

export function withFuel(base: Totals, tariff: Tariff): { totals: Totals; tariff: TariffSnapshot } {
  const { distanceKm, fuelPriceKop, consumptionCentiL } = tariff;
  const byWeight = BigInt(base.byWeightKop) + fuelCost(tariff, base.weightG, CAPACITY_G);
  const byVolume = BigInt(base.byVolumeKop) + fuelCost(tariff, base.volumeCm3, CAPACITY_CM3);
  // Полный рейс по обоим базовым тарифам стоит одинаково. Пропорциональная
  // доплата к каждой ставке сохраняет правило max и ограничение orders_amounts.
  const shipping = byWeight > byVolume ? byWeight : byVolume;
  const total = BigInt(base.goodsKop) + shipping;
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new z.ZodError([{
      code: "custom", path: ["items"], message: "Слишком большая сумма. Уменьшите количество или размеры груза.",
    }]);
  }
  return {
    totals: {
      ...base, byWeightKop: Number(byWeight), byVolumeKop: Number(byVolume),
      shippingKop: Number(shipping), totalKop: Number(total),
    },
    tariff: { distanceKm, fuelPriceKop, consumptionCentiL, fuelKop: Number(shipping) - base.shippingKop },
  };
}
