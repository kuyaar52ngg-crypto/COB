"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, PackageOpen } from "lucide-react";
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
        <div className="sticky top-0 z-10 mb-6 flex items-center justify-between gap-2 border-b border-border bg-white py-4 sm:mb-10 sm:py-7">
          <h1 id="catalog" className="shop-title">Продукты</h1>
          <Button asChild className="px-3 sm:px-5"><Link href="/" prefetch={false}>К оформлению<ArrowRight size={18} /></Link></Button>
        </div>
        {locked && <p role="alert">Завершите предыдущую заявку, чтобы изменить состав.</p>}
        <Products products={catalog.products} items={cart.items} disabled={disabled} update={updateItems} />
        <p className="mt-8 text-sm text-muted-foreground">Учебные данные. Цена, вес с упаковкой и объём указаны за единицу продажи.</p>
      </section>
    </main> : <main className="shop-width pt-7 pb-32 lg:pt-14">
      <div className="grid items-start gap-5 lg:grid-cols-2 lg:gap-16">
        <div className="min-w-0">
          <h1 className="shop-title">Оформить доставку</h1>
          <p className="mt-2 mb-6 text-muted-foreground lg:mb-9">Из Якутска в северные улусы</p>
          <Route directions={catalog.directions} selected={selected} onSelect={onSelect} flights={catalog.flights} disabled={disabled}>
            <section className="mt-6 border-t border-border pt-5 lg:mt-8 lg:pt-7">
              <h2 className="text-xl font-extrabold tracking-tight">Состав заявки</h2>
              <div className="mt-4 grid gap-3 min-[480px]:grid-cols-2">
                <Button asChild variant={filled ? "outline" : "default"} className="min-h-12 border-border px-3">
                  <Link href="/products" prefetch={false}><PackageOpen size={19} />Выбрать товары</Link>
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
      {(!filled || role !== "customer") && <p className="mt-8 text-sm text-muted-foreground">Учебный сервис. Используйте вымышленные данные.</p>}
    </main>}
    <div id="assistant-slot">
      {ready && <Assistant cart={cart} checkout={!products} openCart={() => {
        if (products) router.push("/");
        else document.getElementById(filled ? "cart-summary" : "add-cargo")?.focus();
      }} openCatalog={() => router.push("/products")} />}
    </div>
  </div>;
}
