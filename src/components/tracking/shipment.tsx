"use client";

import { useEffect, useRef } from "react";
import { CircleCheck, CircleX, PackageCheck, Truck } from "lucide-react";
import { RouteMap } from "@/components/map";
import { formatDateTime } from "@/lib/format";
import type { Tracking } from "@/lib/contracts";

export const stages = {
  confirmed: { title: "Подтверждена", Icon: CircleCheck },
  in_transit: { title: "В пути", Icon: Truck },
  delivered: { title: "Доставлена", Icon: PackageCheck },
  cancelled: { title: "Отменена", Icon: CircleX },
};

export function Shipment({ data, focus = false }: { data: Tracking; focus?: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) heading.current?.focus();
  }, [focus]);
  const { title, Icon } = stages[data.status];
  return <article className="grid min-w-0 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:gap-x-16">
    <div className="min-w-0">
      <h1 ref={heading} tabIndex={-1} className="text-base font-semibold wrap-anywhere text-muted-foreground">Заявка № {data.number}</h1>
      <h2 aria-live="polite" className="mt-3 flex items-center gap-3 text-[clamp(1.75rem,4.35vw,3.5rem)] leading-[1.12] font-extrabold tracking-[-.055em]">
        <Icon aria-hidden className="size-[.82em] shrink-0 text-primary" strokeWidth={1.65} />{title}
      </h2>
      <p className="mt-6 text-xl font-bold tracking-tight wrap-anywhere">Якутск → {data.destination.name}</p>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Отправление по расписанию: <time dateTime={data.departureAt}>{formatDateTime(data.departureAt)}</time> по Якутску
      </p>
    </div>
    <div className="min-w-0 lg:row-span-2 lg:self-center">
      <RouteMap destination={data.destination} status={data.status} />
    </div>
    <section className="min-w-0 border-t border-border pt-5">
      <h2 id="tracking-history" className="text-xl font-bold tracking-tight">История доставки</h2>
      <p className="mt-1 text-sm text-muted-foreground">Время Якутска</p>
      <ol aria-labelledby="tracking-history" className="mt-5">
        {data.events.map(event => {
          const current = event.status === data.status;
          return <li key={event.status} aria-current={current ? "step" : undefined}
            className="relative flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pb-5 pl-6 last:pb-0 not-last:before:absolute not-last:before:top-3 not-last:before:bottom-[-.75rem] not-last:before:left-[5px] not-last:before:border-l not-last:before:border-input">
            <span aria-hidden className={"absolute top-1.5 left-0 size-3 rounded-full border-2 border-primary " +
              (current ? "bg-primary ring-4 ring-secondary" : "bg-background")} />
            <span className={current ? "font-extrabold text-primary" : "font-semibold"}>{stages[event.status].title}</span>
            <time className="text-sm text-muted-foreground" dateTime={event.at}>{formatDateTime(event.at)}</time>
          </li>;
        })}
      </ol>
    </section>
  </article>;
}
