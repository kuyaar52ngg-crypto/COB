"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Pencil, Plus } from "lucide-react";
import { formatMoney, formatUnit, formatVolume, formatWeight } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { CatalogItem } from "@/server/admin/catalog";
import { ProductEditor } from "./editor";

type Actions = { pending: boolean; saved: (name: string) => void };

function Edit({ item, pending, saved }: Actions & { item?: CatalogItem }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  return <Dialog open={open} onOpenChange={value => { if (!saving) setOpen(value); }}>
    <DialogTrigger asChild>
      {item ? <Button variant="outline" className="rounded-full border-border bg-transparent text-primary hover:border-primary" size="icon" aria-label={"Изменить · " + item.name} disabled={pending}>
        <Pencil size={17} />
      </Button> : <Button disabled={pending} size="sm" className="rounded-full sm:px-5"><Plus size={18} />Добавить товар</Button>}
    </DialogTrigger>
    <DialogContent className="gap-4 p-4 sm:p-6">
      <DialogTitle className="pr-10 text-2xl font-extrabold tracking-tight">{item ? "Изменить товар" : "Новый товар"}</DialogTitle>
      <DialogDescription className="text-sm text-muted-foreground">
        Укажите стоимость, массу и объём целой упаковки. Подтверждённые заявки не изменятся.
      </DialogDescription>
      <ProductEditor item={item} saving={setSaving} saved={name => { setOpen(false); saved(name); }} />
    </DialogContent>
  </Dialog>;
}

export function Catalog({ items }: { items: CatalogItem[] }) {
  const [notice, setNotice] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  function saved(name: string) {
    setNotice("Сохранено: " + name);
    start(() => router.refresh());
  }
  return <section aria-labelledby="admin-products" className="min-w-0">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 id="admin-products" className="text-2xl font-extrabold tracking-[-.04em] sm:text-3xl">Каталог</h2>
        <p className="mt-1 text-sm text-muted-foreground">На витрине: {items.filter(p => p.available).length} из {items.length}</p>
      </div>
      <Edit pending={pending} saved={saved} />
    </div>
    {(notice || pending) && <p role="status" className="mb-3 rounded-xl bg-secondary px-4 py-3 text-sm font-bold wrap-anywhere text-secondary-foreground">
      {pending ? "Обновляем каталог…" : notice}
    </p>}
    {items.length === 0 && <p className="rounded-2xl border border-dashed border-input p-6 text-center text-muted-foreground">Каталог пуст. Добавьте первый товар.</p>}
    <ul className="divide-y divide-border rounded-2xl border border-border bg-white/55 px-3 empty:hidden sm:px-5">
      {items.map(item => <li key={item.id}
        className="grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1.5 py-4 sm:grid-cols-[5rem_minmax(0,1fr)_auto_auto] sm:gap-x-5">
        <Image src={item.image} alt="" width={90} height={60} unoptimized className="row-span-2 aspect-[3/2] w-full rounded-lg bg-white object-contain sm:row-span-1" />
        <div className="min-w-0 wrap-anywhere">
          <h3 className="font-extrabold tracking-tight sm:text-lg">{item.name}</h3>
          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
            {formatUnit(item.inside, item.insideUnit)} · {formatWeight(item.weightG)} · {formatVolume(item.volumeCm3)}
          </p>
        </div>
        <div className="col-start-2 row-start-2 text-sm sm:col-auto sm:row-auto sm:text-right">
          <span className="text-base font-extrabold tabular-nums">{formatMoney(item.priceKop)}</span> / {item.unit}
          <span className={"mt-1 block w-fit rounded-full px-2 py-1 text-xs font-bold sm:ml-auto " + (item.available ? "bg-secondary text-secondary-foreground" : "bg-amber-100 text-amber-900")}>
            {item.available ? "На витрине" : "Скрыт"}
          </span>
        </div>
        <div className="col-start-3 row-span-2 row-start-1 sm:col-auto sm:row-auto">
          <Edit item={item} pending={pending} saved={saved} />
        </div>
      </li>)}
    </ul>
  </section>;
}
