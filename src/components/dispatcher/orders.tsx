"use client";
import { LoadingScene } from "../scenes";
import { OrderActions } from "./status";

import { useRef, useState } from "react";
import { ChevronRight, ClipboardList, RefreshCw } from "lucide-react";
import type { FlightRow, OrderPage } from "@/server/dispatcher/queries";
import { CAPACITY_CM3, CAPACITY_G, formatDateTime, formatMoney, formatUnit, formatVolume, formatWeight } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Alert, api, Pages, useList } from "./shared";

const states = { confirmed: "Подтверждена", cancelled: "Отменена", in_transit: "В пути", delivered: "Доставлена" };
const contactType = { email: "Почта", phone: "Телефон", telegram: "Telegram" };

export function Capacity({ flight, volume = false, labeled = false }: { flight: FlightRow; volume?: boolean; labeled?: boolean }) {
  const capacity = volume ? CAPACITY_CM3 : CAPACITY_G;
  const free = volume ? flight.remainingCm3 : flight.remainingG;
  const used = capacity - free;
  const format = volume ? formatVolume : formatWeight;
  return <div className="grid min-w-0 gap-1.5 text-sm">
    <div className="flex flex-wrap justify-between gap-x-1">
      <span className={labeled ? "font-bold" : "font-bold lg:sr-only"}>{volume ? "Объём" : "Масса"}</span>
      <span className="text-muted-foreground">Занято</span>
      <span className="font-bold">{format(used)}</span>
    </div>
    <div className="h-2 overflow-hidden rounded-full bg-border" aria-hidden>
      <div className={volume ? "h-full rounded-full bg-foreground" : "h-full rounded-full bg-primary"} style={{ width: 100 * used / capacity + "%" }} />
    </div>
    <div className="flex flex-wrap justify-between gap-x-1">
      <span className="text-muted-foreground">Свободно</span><span className="font-bold">{format(free)}</span>
    </div>
  </div>;
}

type Entry = OrderPage["orders"][number];

export function Orders({ flight, changed }: { flight: FlightRow; changed: () => void }) {
  const [open, setOpen] = useState(false);
  const [cancel, setCancel] = useState<Entry>();
  const [busy, setBusy] = useState(false);
  const source = useRef<HTMLButtonElement>(null);
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [message, setMessage] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  const { data: previous, loading, error } = useList<OrderPage>(open ? `flights/${flight.id}/orders?page=${page}` : null, version);
  const data = loading ? undefined : previous;
  const current = data?.flight ?? flight;
  function refresh(error?: string) {
    setMessage(error ?? "");
    setVersion(v => v + 1);
    changed();
    title.current?.focus();
  }
  function keep() {
    if (busy) return;
    setCancel(undefined);
    requestAnimationFrame(() => source.current?.focus());
  }
  async function confirm(order: Entry) {
    setBusy(true);
    const result = await api("orders/" + order.id + "/cancel", {});
    setBusy(false);
    setCancel(undefined);
    refresh(result.ok ? undefined : result.error.message);
    requestAnimationFrame(() => title.current?.focus());
  }
  return <Dialog open={open} onOpenChange={next => {
    if (cancel) return keep();
    setOpen(next);
    setMessage("");
    setVersion(v => v + 1);
    setPage(1);
  }}>
    <DialogTrigger asChild>
      <Button size="sm" variant="secondary" className="rounded-full sm:col-span-2 lg:col-span-1">
        <span className="lg:sr-only">Заявки </span>{flight.orderCount}
        <span className="sr-only"> · {flight.name} · {formatDateTime(flight.departureAt)}</span>
        <ChevronRight size={16} aria-hidden />
      </Button>
    </DialogTrigger>
    <DialogContent role={cancel ? "alertdialog" : "dialog"}
      className={cancel ? "" : "max-w-3xl gap-4 overflow-x-hidden p-4 sm:p-6"}>
      <DialogTitle ref={title} tabIndex={-1} className="pr-10 text-xl font-extrabold tracking-tight wrap-anywhere sm:text-2xl">
        {cancel ? `Отменить заявку № ${cancel.number}?` : `Заявки · ${current.name}`}
      </DialogTitle>
      <DialogDescription className="text-sm text-muted-foreground">
        {cancel ? `Освободится ${formatWeight(cancel.weightG)} и ${formatVolume(cancel.volumeCm3)}. Восстановить заявку нельзя.`
          : `Дата отправления · ${formatDateTime(current.departureAt)} по Якутску`}
      </DialogDescription>
      {cancel && <div className="flex flex-wrap justify-end gap-2">
        <Button autoFocus variant="outline" disabled={busy} onClick={keep}>Оставить</Button>
        <Button variant="destructive" disabled={busy} onClick={() => confirm(cancel)}>Подтвердить отмену</Button>
      </div>}
      <div className={cancel ? "hidden" : "grid min-w-0 gap-3"}>
        <LoadingScene weightG={CAPACITY_G - current.remainingG} volumeCm3={CAPACITY_CM3 - current.remainingCm3}>
          <div className="grid gap-4 rounded-2xl border border-border bg-white/60 p-4 sm:grid-cols-2 sm:gap-6">
            <Capacity flight={current} labeled /><Capacity flight={current} labeled volume />
          </div>
        </LoadingScene>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span role="status">{loading ? "Загрузка…" : `Всего заявок · ${current.orderCount}`}</span>
          <Button variant="ghost" size="sm" onClick={() => refresh()}><RefreshCw size={16} />Обновить</Button>
        </div>
        <Alert message={message || error} />
        {data && !data.orders.length && <p>На этот рейс заявок пока нет.</p>}
        {data?.orders.map(order => <article key={order.id} className="grid min-w-0 gap-3 rounded-2xl border border-border bg-white/60 p-3 text-sm wrap-anywhere sm:p-5">
          <h3 className="flex flex-wrap items-center justify-between gap-2 text-base font-extrabold">
            № {order.number}<span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-bold text-foreground">
              <ClipboardList size={16} />{states[order.status]}
            </span>
          </h3>
          <p>{order.name} · {contactType[order.contactKind]} · <strong>{order.contact}</strong></p>
          <ul className="grid gap-1 border-y border-border py-2">
            {order.items.map((item, i) => <li key={i}>
              {item.name} · {formatUnit(item.quantity, item.unit)}
              {item.kind === "custom" && <span className="block text-sm font-bold text-amber-800">
                ≈ {formatVolume(item.volumeCm3)} за упаковку. Сверьте объём при приёмке.
              </span>}
              {item.kind === "product" && <> ({formatUnit(item.quantity * item.inside, item.insideUnit)})</>}
            </li>)}
          </ul>
          <p className="font-extrabold tabular-nums">{formatWeight(order.weightG)} · {formatVolume(order.volumeCm3)} · {formatMoney(order.totalKop)}</p>
          <div className="flex flex-wrap items-center justify-between gap-1">
            <details>
              <summary className="min-h-11 cursor-pointer py-3 font-bold text-primary hover:underline">История</summary>
              {order.events.map(event => <p key={event.status}>{formatDateTime(event.at)} · {states[event.status]}</p>)}
            </details>
            <OrderActions id={order.id} status={order.status} departed={current.departed}
              version={order.linkVersion} refresh={refresh} />
            {!current.departed && order.status === "confirmed" && <Button variant="ghost" size="sm"
              className="text-destructive" onClick={event => {
                source.current = event.currentTarget;
                setCancel(order);
              }}>Отменить заявку</Button>}
          </div>
        </article>)}
        {data && <Pages page={page} pages={data.pages} change={next => { setPage(next); title.current?.focus(); }} />}
      </div>
    </DialogContent>
  </Dialog>;
}
