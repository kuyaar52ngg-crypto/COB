import { expect, it } from "vitest";
import { fuelCost, tariffSchema, withFuel } from "@/lib/pricing";
import { CAPACITY_CM3, CAPACITY_G } from "@/lib/format";

const tariff = { distanceKm: 1000, consumptionCentiL: 2000, fuelPriceKop: 8000 };
const base = {
  weightG: 40_000, volumeCm3: 200_000, goodsKop: 408_000,
  byWeightKop: 400_000, byVolumeKop: 500_000, shippingKop: 500_000, totalKop: 908_000,
};
const fields = {
  directionId: "test", revision: 0, enabled: true, distanceKm: "1000", fuelPrice: "80,00", consumption: "20.0",
};

it("валидация: принимаем рубли и литры с запятой или точкой; храним только целые единицы", () => {
  expect(tariffSchema.parse(fields)).toMatchObject(tariff);
  expect(tariffSchema.parse({ ...fields, consumption: "0,01", fuelPrice: "72.05" }))
    .toMatchObject({ consumptionCentiL: 1, fuelPriceKop: 7205 });
  for (const invalid of [
    { distanceKm: "50001" }, { distanceKm: "1.1" }, { distanceKm: "0" },
    { fuelPrice: -1 }, { fuelPrice: "0,00" }, { fuelPrice: "10000.01" }, { fuelPrice: "1e2" },
    { consumption: "" }, { consumption: "0.099" }, { consumption: "500.01" },
    { enabled: "true" }, { revision: -1 }, { shippingKop: 0 },
  ]) expect(tariffSchema.safeParse({ ...fields, ...invalid }).success).toBe(false);
});

it("на цену отдельно влияют путь, цена литра и расход; при равной загрузке доплата одна", () => {
  const priced = withFuel(base, tariff);
  expect(priced.tariff.fuelKop).toBe(20_000);
  expect(priced.totals).toEqual({ ...base, byWeightKop: 416_000, byVolumeKop: 520_000,
    shippingKop: 520_000, totalKop: 928_000 });
  for (const factor of [{ distanceKm: 2000 }, { consumptionCentiL: 4000 }, { fuelPriceKop: 16000 }]) {
    expect(withFuel(base, { ...tariff, ...factor }).tariff.fuelKop).toBe(40_000);
  }
  const full = withFuel({
    ...base, weightG: CAPACITY_G, volumeCm3: CAPACITY_CM3,
    byWeightKop: 40_000_000, byVolumeKop: 40_000_000, shippingKop: 40_000_000,
  }, tariff);
  expect(BigInt(full.tariff.fuelKop)).toBe(fuelCost(tariff));
  expect(full.totals.shippingKop).toBe(41_600_000);
});

it("копейки округляем после вычисления доли, не теряем точность при больших суммах", () => {
  const t = { distanceKm: 1, consumptionCentiL: 1000, fuelPriceKop: 49 };
  expect(fuelCost(t, 1, 10)).toBe(0n); // 4,9 коп. × 10% = 0,49
  expect(fuelCost({ ...t, fuelPriceKop: 50 }, 1, 10)).toBe(1n);
  expect(() => withFuel({ ...base, goodsKop: Number.MAX_SAFE_INTEGER - 500_000 }, tariff))
    .toThrow(/большая сумма/);
});
