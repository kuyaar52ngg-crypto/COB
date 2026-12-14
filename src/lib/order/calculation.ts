import { z } from "zod";
import type { Cart, Item, Product, Totals } from "@/lib/contracts";
import { cartSchema, scaledUnits } from "./validation";
import { estimatedVolume } from "./cargo";

type Snapshot = Omit<Product, "id" | "image"> & {
  kind: Item["kind"];
  productId: string | null;
  quantity: number;
};

function snapshot(item: Item, index: number, catalog: Map<string, Product>): Snapshot {
  const { kind, quantity } = item;
  if (item.kind === "custom") {
    return {
      kind, quantity, productId: null, name: item.name, unit: "упаковка", inside: 1,
      insideUnit: "упаковка", priceKop: 0,
      weightG: Number(scaledUnits(item.weightKg, 3)),
      // Явный объём есть только у старых локальных расчётов. Внешние заявки проходят verifiedCargo.
      volumeCm3: item.volumeM3 ? Number(scaledUnits(item.volumeM3, 6)) : estimatedVolume(item),
    };
  }
  const product = catalog.get(item.productId);
  if (!product) {
    throw new z.ZodError([{
      code: "custom", path: ["items", index, "productId"],
      message: "Товар больше недоступен. Удалите его из заявки.",
    }]);
  }
  const { id, name, unit, inside, insideUnit, priceKop, weightG, volumeCm3 } = product;
  return { kind, quantity, productId: id, name, unit, inside, insideUnit, priceKop, weightG, volumeCm3 };
}

function kop(halfKop: bigint) {
  return (halfKop + 1n) / 2n;
}

export function calculate(cart: Cart, products: readonly Product[]) {
  const catalog = new Map(products.map(product => [product.id, product]));
  const items = cartSchema.parse(cart).items.map((item, i) => snapshot(item, i, catalog));
  let weight = 0n, volume = 0n, goods = 0n;
  for (const item of items) {
    const packs = BigInt(item.quantity);
    weight += BigInt(item.weightG) * packs;
    volume += BigInt(item.volumeCm3) * packs;
    goods += BigInt(item.priceKop) * packs;
  }
  // Обе ставки в половинах копейки за 1 г и за 1 см³. Сравниваем после суммирования.
  const byWeight = weight * 20n;
  const byVolume = volume * 5n;
  const shipping = kop(byWeight > byVolume ? byWeight : byVolume);
  if (goods + shipping > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new z.ZodError([{
      code: "custom", path: ["items"], message: "Слишком большая сумма. Уменьшите количество или размеры груза.",
    }]);
  }
  const totals: Totals = {
    weightG: Number(weight), volumeCm3: Number(volume), goodsKop: Number(goods),
    byWeightKop: Number(kop(byWeight)), byVolumeKop: Number(kop(byVolume)),
    shippingKop: Number(shipping), totalKop: Number(goods + shipping),
  };
  return { totals, items };
}
