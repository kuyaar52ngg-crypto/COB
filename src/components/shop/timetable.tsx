"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatDateTime, normalizeName } from "@/lib/format";
import { readDraft, readPending, writeDraft } from "@/lib/shop/storage";
import type { Catalog } from "@/lib/contracts";

export function Timetable({ catalog }: { catalog: Catalog }) {
  const [search, setSearch] = useState("");
  const [warning, setWarning] = useState<string>();
  const router = useRouter();
  const matches = catalog.directions.filter(d => normalizeName(d.name + " " + d.district).includes(normalizeName(search)));

  function select(directionId: string) {
    if (readPending()) return router.push("/");
    const draft = readDraft({ directionId, items: [] });
    const error = writeDraft({ ...draft.cart, directionId });
    if (error) return setWarning(error);
    router.push("/");
  }

  return <main className="shop-width py-8 sm:py-12">
    <div className="mb-7 flex flex-wrap items-end justify-between gap-5">
      <div>
        <h1 className="shop-title">Расписание</h1>
        <p className="mt-2 text-muted-foreground">Дата отправления по времени Якутска</p>
      </div>
      <label className="relative w-full sm:max-w-xs">
        <Search className="absolute top-3 left-3 text-muted-foreground" size={19} />
        <Input className="pl-10" type="search" aria-label="Пункт или район" placeholder="Пункт или район"
          value={search} onChange={event => setSearch(event.target.value)} />
      </label>
    </div>
    {warning && <p role="alert" className="text-amber-800">{warning}</p>}
    <ul className="divide-y divide-border border-y border-border">
      {matches.map(d => {
        const flights = catalog.flights.filter(f => f.directionId === d.id);
        return <li key={d.id} className="grid gap-3 py-5 sm:grid-cols-[1fr_1fr_auto] sm:items-center lg:grid-cols-[1fr_1.5fr_auto]">
          <div className="wrap-anywhere">
            <h2 className="text-lg font-bold">{d.name}</h2>
            <p className="text-sm text-muted-foreground">{d.district}</p>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm font-semibold">
            {flights.length ? flights.map(f => <time key={f.id} dateTime={f.departureAt}>{formatDateTime(f.departureAt)}</time>)
              : <span className="text-muted-foreground">Рейсов пока нет</span>}
          </div>
          <Button variant="secondary" aria-label={"Оформить · " + d.name} onClick={() => select(d.id)}>Оформить<ArrowRight size={16} /></Button>
        </li>;
      })}
    </ul>
    {!matches.length && <p role="status" className="py-6">{search ? "Ничего не найдено. Измените запрос." : "Направлений пока нет."}</p>}
  </main>;
}
