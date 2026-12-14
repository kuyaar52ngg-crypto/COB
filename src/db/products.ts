import type { Product } from "../lib/contracts";

// Две первые единицы продажи заданы кейсом. Последующие шесть учебные.
const catalog: [string, string, string, number, string, number, number, number][] = [
  ["oil", "Масло Sunny Gold", "ящик", 12, "бутылка", 180_000, 12_000, 40_000],
  ["eggs", "Яйца", "десяток", 10, "яйцо", 12_000, 750, 5_000],
  ["rice", "Рис", "упаковка", 6, "пачка", 72_000, 6_100, 9_000],
  ["flour", "Мука", "упаковка", 5, "пакет", 45_000, 5_100, 8_500],
  ["sugar", "Сахар", "упаковка", 10, "пакет", 95_000, 10_200, 14_000],
  ["pasta", "Макароны", "коробка", 12, "пачка", 84_000, 5_000, 17_000],
  ["milk", "Сгущённое молоко", "ящик", 12, "банка", 144_000, 5_200, 6_500],
  ["tea", "Чай", "коробка", 10, "пачка", 135_000, 1_200, 7_500],
];

export const initialProducts: (Product & { position: number })[] = catalog.map(
  ([id, name, unit, inside, insideUnit, priceKop, weightG, volumeCm3], position) => ({
    id, name, unit, inside, insideUnit, priceKop, weightG, volumeCm3, position,
    image: `/products/${id}.webp`,
  }),
);
