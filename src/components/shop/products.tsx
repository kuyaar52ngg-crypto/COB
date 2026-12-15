import Image from "next/image";
import { useRef, useState } from "react";
import { Minus, Package, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Item, Product } from "@/lib/contracts";
import { formatMoney, formatUnit, formatVolume, formatWeight } from "@/lib/format";
import { MAX_QUANTITY } from "@/lib/order";

export function Photo({ product, eager = false }: { product: Product; eager?: boolean }) {
  const [failed, setFailed] = useState(false);
  return <div className="grid aspect-[3/2] place-items-center overflow-hidden rounded-2xl bg-white/65">
    {failed ? <Package size={52} className="text-muted-foreground" aria-label="Фото недоступно" /> :
      <Image className="h-full w-full object-contain mix-blend-multiply motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.035]" unoptimized loading={eager ? "eager" : "lazy"} src={product.image} alt="" width={800} height={534} onError={() => setFailed(true)} />}
  </div>;
}

type Actions = { quantity: number; name: string; onChange: (n: number) => void; disabled?: boolean };

export function Stepper({ quantity, name, onChange, disabled }: Actions) {
  return <div className="flex items-center justify-between rounded-full bg-secondary font-bold text-primary [&>button]:rounded-full [&>button]:hover:bg-primary [&>button]:hover:text-white">
    <Button size="icon" variant="ghost" disabled={disabled} aria-label={"Уменьшить количество · " + name}
      onClick={() => onChange(quantity - 1)}><Minus size={19} /></Button>
    <span className="min-w-0 text-center text-sm wrap-anywhere">{quantity}</span>
    <Button size="icon" variant="ghost" disabled={disabled || quantity >= MAX_QUANTITY}
      aria-label={"Увеличить количество · " + name} onClick={() => onChange(quantity + 1)}><Plus size={19} /></Button>
  </div>;
}

function ProductCard({ product: p, quantity, onChange, disabled, eager }: Omit<Actions, "name"> & { product: Product; eager: boolean }) {
  const addButton = useRef<HTMLButtonElement>(null);
  return <article className="group flex min-w-0 flex-col gap-2 wrap-anywhere">
    <Photo product={p} eager={eager} />
    <h2 className="mt-2 text-base leading-tight font-bold tracking-tight sm:text-xl">{p.name}</h2>
    <p className="text-xs font-medium text-muted-foreground sm:text-sm">
      {formatWeight(p.weightG)} · {formatVolume(p.volumeCm3)}
    </p>
    <p className="mt-auto pt-1 text-lg font-extrabold tracking-tight sm:text-2xl">{formatMoney(p.priceKop)}
      <span className="text-xs font-medium text-muted-foreground sm:text-sm"> / {p.unit}</span>
    </p>
    <p aria-live="polite" className="mb-1.5 text-xs font-semibold sm:text-sm">
      {formatUnit(quantity || 1, p.unit)} → {formatUnit((quantity || 1) * p.inside, p.insideUnit)}
    </p>
    {quantity > 0 ? <Stepper name={p.name} quantity={quantity} disabled={disabled} onChange={next => {
      onChange(next);
      if (next === 0) requestAnimationFrame(() => addButton.current?.focus({ preventScroll: true }));
    }} /> :
      <Button ref={addButton} variant="outline" aria-label={"Добавить · " + p.name} disabled={disabled}
        className="rounded-full border-primary px-2 text-primary hover:bg-primary hover:text-white"
        onClick={event => {
          const card = event.currentTarget.closest("article");
          onChange(1);
          requestAnimationFrame(() => card?.querySelector<HTMLButtonElement>("button:last-child")?.focus({ preventScroll: true }));
        }}><Plus size={18} aria-hidden />Добавить</Button>}
  </article>;
}

export function Products({ products, items, update, disabled }: {
  products: Product[]; items: Item[]; update: (items: Item[]) => void; disabled: boolean;
}) {
  if (!products.length) return <form className="grid justify-items-start gap-3 rounded-2xl border border-border p-6">
    <Package className="text-primary" aria-hidden />
    <p>Продуктов пока нет. Можно отправить свой груз.</p>
    <Button className="rounded-full" variant="outline" type="submit">Повторить</Button>
  </form>;
  return <div className="grid grid-cols-2 gap-x-4 gap-y-9 sm:gap-x-7 sm:gap-y-12 md:grid-cols-3 lg:grid-cols-4">
    {products.map((product, position) => {
      const index = items.findIndex(i => i.kind === "product" && i.productId === product.id);
      return <ProductCard key={product.id} product={product} eager={position < 2} quantity={items[index]?.quantity ?? 0} disabled={disabled}
        onChange={quantity => {
          const next = items.slice();
          if (!quantity) next.splice(index, 1);
          else next[index < 0 ? items.length : index] = { kind: "product", productId: product.id, quantity };
          update(next);
        }} />;
    })}
  </div>;
}
