"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatDateTime, normalizeName } from "@/lib/format";
import { readDraft, readPending, writeDraft } from "@/lib/shop/storage";
import type { Catalog } from "@/lib/contracts";
import { FlightLoad } from "./flight-load";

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

  return <main className="shop-width py-9 sm:py-16">
    <div className="mb-8 flex flex-wrap items-end justify-between gap-6 lg:mb-12">
      <div>
        <h1 className="text-[clamp(2.5rem,6vw,5rem)] leading-[1.08] font-bold tracking-[-.055em] wrap-anywhere">Расписание</h1>
        <p className="mt-2 text-muted-foreground">Время отправления по Якутску и загрузка машин</p>
      </div>
      <label className="relative w-full sm:max-w-xs">
        <Search className="absolute top-3 left-3 text-muted-foreground" size={19} />
        <Input className="rounded-full bg-white/70 pl-10" type="search" aria-label="Пункт или район" placeholder="Пункт или район"
          value={search} onChange={event => setSearch(event.target.value)} />
      </label>
    </div>
    {warning && <p role="alert" className="text-amber-800">{warning}</p>}
    <ul className="divide-y divide-border border-y border-border">
      {matches.map(d => {
        const flights = catalog.flights.filter(f => f.directionId === d.id);
        return <li key={d.id} className="grid gap-5 py-6 sm:grid-cols-[1fr_auto] sm:items-center lg:grid-cols-[minmax(0,1fr)_minmax(0,2.6fr)_auto]">
          <div className="wrap-anywhere">
            <h2 className="text-xl font-bold tracking-tight">{d.name}</h2>
            <p className="text-sm text-muted-foreground">{d.district}</p>
          </div>
          <div className="grid gap-x-7 gap-y-4 text-sm sm:col-span-2 sm:grid-cols-2 lg:col-span-1">
            {flights.length ? flights.map(f => <div key={f.id} className="min-w-0">
              <time className="font-bold" dateTime={f.departureAt}>{formatDateTime(f.departureAt)}</time>
              <FlightLoad flight={f} />
            </div>)
              : <span className="text-muted-foreground">Рейсов пока нет</span>}
          </div>
          <Button variant="outline" className="rounded-full border-primary text-primary sm:col-start-2 sm:row-start-1 lg:col-start-3" aria-label={"Оформить · " + d.name} onClick={() => select(d.id)}>Оформить<ArrowRight size={16} /></Button>
        </li>;
      })}
    </ul>
    {!matches.length && <p role="status" className="py-6">{search ? "Ничего не найдено. Измените запрос." : "Направлений пока нет."}</p>}
  </main>;
}
