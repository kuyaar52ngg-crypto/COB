import { Box, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Item, Product } from "@/lib/contracts";
import { formatMoney, formatUnit, formatVolume, formatWeight } from "@/lib/format";
import { estimatedVolume } from "@/lib/order/cargo";
import { CargoDialog } from "./cargo";
import { Photo, Stepper } from "./products";

export function Lines({ items, products, update, disabled, fields }: {
  items: Item[]; products: Product[]; update: (items: Item[]) => void; disabled: boolean; fields?: Record<string, string>;
}) {
  return <section>
    <h2 className="mb-2 text-2xl font-bold tracking-[-.035em] sm:text-3xl">Состав заявки</h2>
    <ul className="divide-y divide-border">
      {items.map((item, index) => {
        const product = item.kind === "product" ? products.find(p => p.id === item.productId) : null;
        const name = item.kind === "custom" ? item.name : product?.name ?? "Недоступный товар";
        const { quantity } = item;
        const replace = (next: Item) => update(items.map((line, i) => index === i ? next : line));
        const remove = () => update(items.filter((_, i) => i !== index));
        const error = Object.entries(fields ?? {}).find(([key]) => key.startsWith("items." + index + "."))?.[1];
        return <li key={index} className="flex flex-wrap items-center gap-x-3 gap-y-3 py-5">
          <div className="grid w-16 place-items-center sm:w-24 [&>div]:rounded-lg">
            {product ? <Photo product={product} /> : <div className="grid aspect-[3/2] w-full place-items-center bg-secondary text-primary">
              <Box size={26} strokeWidth={1.6} aria-hidden />
            </div>}
          </div>
          <div className="min-w-32 flex-1 wrap-anywhere">
            <h3 className="font-bold tracking-tight sm:text-lg">{name}</h3>
            <p className="text-sm text-muted-foreground">{product
              ? formatUnit(quantity, product.unit) + " → " + formatUnit(quantity * product.inside, product.insideUnit)
              : item.kind === "custom" ? formatUnit(quantity, "упаковка") + " по " + item.weightKg.replace(".", ",") + " кг"
              : "Удалите эту позицию"}</p>
            {item.kind === "custom" && <p className="text-sm text-muted-foreground">
              ≈ {formatVolume(estimatedVolume(item))} за упаковку · {item.estimate ? "по фото и весу" : "по весу"}.
              {" "}Объём нужно сверить при приёмке.
            </p>}
            {product && <p className="text-xs text-muted-foreground">{formatWeight(quantity * product.weightG)} · {formatVolume(quantity * product.volumeCm3)}</p>}
          </div>
          {product && <strong>{formatMoney(product.priceKop * quantity)}</strong>}
          <div className="ml-auto flex w-full items-center justify-end sm:w-auto [&>button]:rounded-full">
            <div className="mr-auto w-36 sm:ml-4">
              <Stepper quantity={quantity} name={name} disabled={disabled}
                onChange={n => n ? replace({ ...item, quantity: n }) : remove()} />
            </div>
            {item.kind === "custom" && <CargoDialog disabled={disabled} existing={item} save={replace} />}
            <Button variant="ghost" size="icon" disabled={disabled} onClick={remove} aria-label={"Удалить · " + name}>
              <Trash2 size={18} aria-hidden />
            </Button>
          </div>
          {error && <p className="w-full text-sm text-destructive">{error}</p>}
        </li>;
      })}
    </ul>
  </section>;
}
