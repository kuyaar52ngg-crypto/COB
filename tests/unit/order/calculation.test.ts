import { expect, test } from "vitest";
import { initialProducts } from "@/db/products";
import { calculate, pickFlight } from "@/lib/order";

const custom = (weightKg: string, volumeM3: string, quantity = 1) => ({
  kind: "custom" as const, name: "Коробка", quantity, weightKg, volumeM3,
});

test("А1. Два ящика масла, четыре десятка яиц и коробка стоят 9 080 ₽ по цене каталога", () => {
  const items = [
    { kind: "product" as const, productId: "oil", quantity: 2, weightG: 1, volumeCm3: 1, priceKop: 1 },
    { kind: "product" as const, productId: "eggs", quantity: 4 },
    custom("13", "0,10"),
  ];
  expect(calculate({ directionId: "d", items }, initialProducts)).toEqual({
    totals: {
      weightG: 40_000, volumeCm3: 200_000, goodsKop: 408_000, byWeightKop: 400_000,
      byVolumeKop: 500_000, shippingKop: 500_000, totalKop: 908_000,
    },
    items: [
      {
        kind: "product", productId: "oil", quantity: 2, name: "Масло Sunny Gold", unit: "ящик",
        inside: 12, insideUnit: "бутылка", priceKop: 180_000, weightG: 12_000, volumeCm3: 40_000,
      },
      {
        kind: "product", productId: "eggs", quantity: 4, name: "Яйца", unit: "десяток",
        inside: 10, insideUnit: "яйцо", priceKop: 12_000, weightG: 750, volumeCm3: 5_000,
      },
      {
        kind: "custom", productId: null, quantity: 1, name: "Коробка", unit: "упаковка",
        inside: 1, insideUnit: "упаковка", priceKop: 0, weightG: 13_000, volumeCm3: 100_000,
      },
    ],
  });
});

test("свой груз оплачивается по большей общей ставке, половина копейки округляется вверх", () => {
  const price = (...items: ReturnType<typeof custom>[]) =>
    calculate({ directionId: "d", items }, []).totals.totalKop;
  expect(price(custom("20", "0.01"))).toBe(200_000);
  expect(price(custom("1", "0.004"))).toBe(10_000);
  expect(price(custom("1", "0.001"), custom("0.25", "0.004"))).toBe(12_500);
  expect(price(custom("0.001", "0.000005"), custom("0.001", "0.000005"))).toBe(25);
  expect(price(custom("1", "0.004001"))).toBe(10_003);
});

test("суммы сверх диапазона безопасных целых отклоняются до сериализации", () => {
  const items = [custom("2000000", "1", 999_999)];
  expect(() => calculate({ directionId: "d", items }, [])).toThrow(/Слишком/);
});

test("выбор ближайшей подходящей даты и причины пропуска по обоим ограничениям", () => {
  const first = {
    id: "a", directionId: "d", departureAt: "2030-01-01T01:00:00Z", remainingG: 100_000, remainingCm3: 150_000,
  };
  const second = {
    ...first, id: "b", departureAt: "2030-01-08T01:00:00Z", remainingG: 4_000_000, remainingCm3: 16_000_000,
  };
  function pick(weight: string, volume: string, schedule = [second, first]) {
    return pickFlight(calculate({ directionId: "d", items: [custom(weight, volume)] }, []).totals, schedule);
  }
  expect(pick("100", "0.15")).toEqual({ flight: first, reason: null, skipped: null });
  for (const [weight, volume] of [["101", "0.1"], ["100.001", "0.1"], ["1", "0.150001"], ["4000", "16"]]) {
    expect(pick(weight, volume)).toEqual({ flight: second, reason: null, skipped: first });
  }
  expect(pick("4000.001", "1").reason).toBe("TOO_LARGE");
  expect(pick("1", "16.000001").reason).toBe("TOO_LARGE");
  expect(pick("101", "0.16", [first])).toEqual({ flight: null, reason: "NO_SPACE", skipped: first });
  expect(pick("1", "0.1", []).reason).toBe("NO_FLIGHTS");
});
