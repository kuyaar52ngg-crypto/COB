"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, ShoppingBag } from "lucide-react";
import { Assistant } from "../assistant";
import { RouteMap } from "../map";
import { Button } from "@/components/ui/button";
import type { Cart, Catalog } from "@/lib/contracts";
import { MAX_ITEMS } from "@/lib/order";
import { readDraft, readPending, writeDraft } from "@/lib/shop/storage";
import { Products } from "./products";
import { CargoDialog } from "./cargo";
import { Lines } from "./lines";
import { Summary } from "./summary";
import { Contact } from "./contact";
import { Confirm, Success } from "./confirmation";
import { useCheckout, type Confirmation } from "./use-checkout";
import { Route } from "./route";

export function Shop({ catalog, products, role }: { catalog: Catalog; products: boolean; role?: string }) {
  const router = useRouter();
  const [initial] = useState<Cart>(() => ({
    directionId: catalog.directions.find(d => d.name === "Чокурдах")?.id ?? catalog.directions[0]?.id ?? "", items: [],
  }));
  const [cart, setCart] = useState(initial);
  const [warning, setWarning] = useState<string>();
  const [ready, setReady] = useState(false);
  const [success, setSuccess] = useState<Confirmation>();
  const order = useCheckout(cart, result => {
    const cleared = { ...cart, items: [] };
    setCart(cleared);
    setWarning(writeDraft(cleared));
    setSuccess(result);
    requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      document.getElementById("success")?.focus({ preventScroll: true });
    });
  });
  const { quote, issue, retry, setPending, locked } = order;
  useEffect(() => {
    const saved = readDraft(initial);
    queueMicrotask(() => {
      const pending = readPending();
      setPending(pending);
      setCart(pending?.cart ?? saved.cart);
      setWarning(saved.warning);
      setReady(true);
    });
  }, [initial, setPending]);

  function update(next: Cart) {
    if (locked || !ready) return;
    if (next.items.length > MAX_ITEMS) return setWarning("В заявке может быть до 100 строк.");
    order.reset();
    setCart(next);
    setWarning(writeDraft(next));
  }

  const updateItems = (items: Cart["items"]) => update({ ...cart, items });
  const selected = catalog.directions.find(d => d.id === cart.directionId);
  const onSelect = (directionId: string) => update({ ...cart, directionId });
  const disabled = !ready || locked;
  const filled = cart.items.length > 0;
  if (success) return <Success result={success} start={() => setSuccess(undefined)} />;

  return <div className="shop">
    {warning && <p className="shop-width py-3 text-amber-800" role="alert">{warning}</p>}
    {products ? <main className="shop-width pb-24">
      <section aria-labelledby="catalog">
        <div className="sticky top-0 z-10 mb-6 flex items-center justify-between gap-2 border-b border-border bg-background py-4 sm:mb-10 sm:py-7">
          <h1 id="catalog" className="shop-title">Продукты</h1>
          <Button asChild className="px-3 sm:px-5"><Link href="/" prefetch={false}>К оформлению<ArrowRight size={18} /></Link></Button>
        </div>
        {locked && <p role="alert">Завершите предыдущую заявку, чтобы изменить состав.</p>}
        <Products products={catalog.products} items={cart.items} disabled={disabled} update={updateItems} />
        <p className="mt-8 text-sm text-muted-foreground">Цена, вес с упаковкой и объём указаны за единицу продажи.</p>
      </section>
    </main> : <main className="shop-width pt-8 pb-10 sm:pt-12 lg:pt-[clamp(3.5rem,6vw,6rem)]">
      <div className="grid items-center gap-6 sm:gap-9 lg:grid-cols-[minmax(0,.88fr)_minmax(0,1.12fr)] lg:gap-[5vw] xl:gap-20">
        <div className="min-w-0">
          <h1 className="mb-7 text-[clamp(3rem,14vw,4.75rem)] leading-[1.01] font-[710] tracking-[-.053em] text-balance sm:mb-9 lg:mb-12 lg:text-[clamp(4.25rem,6.65vw,5.95rem)]">
            Оформить доставку
          </h1>
          <Route directions={catalog.directions} selected={selected} onSelect={onSelect} flights={catalog.flights} disabled={disabled}>
            <section aria-label="Состав заявки" className="mt-6 sm:mt-8">
              <div className="grid gap-2.5 min-[480px]:grid-cols-[1fr_1.1fr] lg:grid-cols-[1fr_1.08fr] [&>[data-slot=button]]:min-h-13 [&>[data-slot=button]]:rounded-full [&>[data-slot=button]]:px-3 [&>button]:border-primary/50 [&>button]:text-primary">
                <Button asChild>
                  <Link href="/products" prefetch={false}><ShoppingBag size={19} aria-hidden />Выбрать товары</Link>
                </Button>
                <CargoDialog disabled={disabled || cart.items.length >= MAX_ITEMS} save={item => updateItems([...cart.items, item])} />
              </div>
              {cart.items.length >= MAX_ITEMS && <p role="alert">В заявке может быть до 100 строк.</p>}
            </section>
          </Route>
        </div>
        {selected && <RouteMap destination={selected} status="confirmed" directions={catalog.directions}
          onSelect={disabled ? undefined : onSelect} />}
      </div>
      {filled && <form noValidate autoComplete="off" onSubmit={role === "customer" ? order.submit : event => event.preventDefault()}
        className="mt-6 grid items-start gap-8 border-t border-border pt-5 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-14 lg:pt-8">
        <div className="grid min-w-0 gap-5">
          <Lines items={cart.items} products={catalog.products} update={updateItems} disabled={disabled} fields={order.problem?.fields ?? issue?.fields} />
          {role === "customer" && <Contact form={order.form} saving={order.saving} />}
        </div>
        <aside tabIndex={-1} id="cart-summary" className="grid min-w-0 gap-5 rounded-lg bg-muted p-4 sm:p-6 lg:sticky lg:top-5">
          <h2 className="text-lg font-extrabold wrap-anywhere">Якутск → {selected?.name ?? "Выберите пункт"}</h2>
          {cart.directionId && !order.pending && <Summary quote={quote} issue={issue} retry={retry} />}
          <Confirm order={order} role={role} />
        </aside>
      </form>}
    </main>}
    <div id="assistant-slot" className={filled && !products ? "max-lg:pb-24" : undefined}>
      {ready && <Assistant cart={cart} checkout={!products} openCart={() => {
        if (products) router.push("/");
        else document.getElementById(filled ? "cart-summary" : "add-cargo")?.focus();
      }} openCatalog={() => router.push("/products")} />}
    </div>
  </div>;
}
