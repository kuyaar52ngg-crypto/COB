"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { CalendarDays, Clock3, Eye, EyeOff, MapPin, MessageCircle, RefreshCw, Route, Truck, X } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Direction } from "@/lib/contracts";
import { formatDateTime, normalizeName } from "@/lib/format";
import type { FlightPage } from "@/server/dispatcher/queries";
import { Alert, api, Field, Pages, useList } from "./shared";
import { filtersSchema } from "./validation";
import { CreateDirection, CreateFlight, selectStyle } from "./schedule";
import { Capacity, Orders } from "./orders";

const empty = { directionId: "", date: "" };
const tableRow = "grid gap-4 sm:px-4 lg:grid-cols-[1.1fr_1.1fr_1fr_1fr_5rem] lg:items-center lg:gap-10";

function Schedule({ directions, version, refresh }: {
  directions: Direction[]; version: number; refresh: () => void;
}) {
  const [filters, setFilters] = useState(empty);
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState("");
  const top = useRef<HTMLDivElement>(null);
  const { register, handleSubmit, reset, formState: { errors } } = useForm({
    resolver: zodResolver(filtersSchema), defaultValues: empty,
  });
  const params = new URLSearchParams({ ...filters, page: String(page) });
  const { data, loading, error } = useList<FlightPage>("flights?" + params, version);
  const filtered = filters.date || filters.directionId;

  function apply(values: typeof empty, message = "") {
    setNotice(message);
    setFilters(values);
    reset(values);
    setPage(1);
    refresh();
  }
  return <>
    <div className="my-5 flex items-center justify-between gap-2 sm:my-7">
      <h1 className="text-[26px] font-extrabold tracking-tight sm:text-4xl">Рейсы</h1>
      <CreateFlight key={filters.directionId} directions={directions} directionId={filters.directionId}
        saved={({ directionId, date }) => apply({ directionId, date }, "Рейс добавлен.")} />
    </div>
    <form className="mb-5 flex flex-wrap items-end gap-2 sm:gap-3" noValidate onSubmit={handleSubmit(values => apply(values))}>
      <div className="w-full min-w-0 sm:max-w-sm sm:flex-1">
        <Field label="Направление" error={errors.directionId?.message}>
          <select className={selectStyle} {...register("directionId")}>
            <option value="">Все направления</option>
            {directions.map(d => <option key={d.id} value={d.id}>{d.name}{!d.active && " (скрыто)"}</option>)}
          </select>
        </Field>
      </div>
      <div className="w-full min-w-0 sm:max-w-52 sm:flex-1">
        <Field label="Дата отправления" error={errors.date?.message}>
          <Input type="date" aria-invalid={!!errors.date} {...register("date")} />
        </Field>
      </div>
      <Button type="submit" variant="secondary" size="sm">Применить</Button>
      <Button variant="ghost" size="sm" onClick={() => apply(empty)}>Сбросить</Button>
      <Button variant="ghost" className="ml-auto" size="sm" onClick={refresh}><RefreshCw size={16} />Обновить</Button>
    </form>
    <Alert message={error || (Object.keys(errors).length ? "Проверьте фильтры." : "")} />
    <div className="mb-3 flex flex-wrap justify-between gap-2 text-sm text-muted-foreground" tabIndex={-1} ref={top}>
      <span role="status">{notice} {loading ? "Обновляем…" : data && `Рейсов · ${data.total}`}</span>
      <span className="flex items-center gap-1.5"><Clock3 size={15} />Время по Якутску</span>
    </div>
    {data && !data.total && <div className="rounded-2xl bg-white p-8 text-center">
      {filtered ? <>Рейсы не найдены. <Button variant="link" onClick={() => apply(empty)}>Сбросить фильтры</Button></>
        : "Рейсов пока нет. Нажмите «Создать рейс», чтобы добавить первое отправление."}
    </div>}
    {!!data?.total && <div className="grid border-b border-border">
      <div className={tableRow + " hidden bg-muted py-3 text-sm font-bold text-muted-foreground lg:grid"}>
        <span>Направление</span><span>Дата отправления</span><span>Масса</span><span>Объём</span><span>Заявки</span>
      </div>
      {data.flights.map(flight => <article key={flight.id}
        className={tableRow + " border-t border-border py-4 lg:hover:bg-muted"}>
        <h2 className="text-base font-bold [overflow-wrap:anywhere]">
          {flight.name}
          {!flight.active && <span className="flex items-center gap-1 text-sm text-amber-800"><EyeOff size={15} />Скрыто</span>}
        </h2>
        <div className="text-sm font-semibold">
          <span className="block text-muted-foreground lg:sr-only">Дата отправления</span>
          <time dateTime={flight.departureAt}>{formatDateTime(flight.departureAt)}</time>
          {flight.departed && <span className="flex items-center gap-1 text-muted-foreground"><Truck size={16} />Отправлен</span>}
        </div>
        <Capacity flight={flight} />
        <Capacity flight={flight} volume />
        <Orders flight={flight} changed={refresh} />
      </article>)}
    </div>}
    {data && <Pages page={page} pages={data.pages} change={next => { setPage(next); top.current?.focus(); }} />}
  </>;
}

function Directions({ rows, refresh }: { rows: Direction[]; refresh: () => void }) {
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const items = rows.filter(row => normalizeName(row.name + " " + row.district).includes(normalizeName(search)));
  async function toggle(row: Direction) {
    setPending(row.id);
    const result = await api("directions/" + row.id, { active: !row.active }, "PATCH");
    setError(result.ok ? "" : result.error.message);
    refresh();
    setPending("");
  }
  return <>
    <div className="my-5 flex flex-wrap items-center justify-between gap-2 sm:my-7">
      <h1 className="text-2xl font-extrabold tracking-tight sm:text-4xl">Направления</h1>
      <CreateDirection saved={name => { setSearch(name); refresh(); }} />
    </div>
    <p className="mb-5 text-sm text-muted-foreground">Скрытые пункты недоступны для новых заявок. Рейсы и история сохранятся.</p>
    <div className="mb-4 flex flex-wrap items-end gap-2">
      <div className="min-w-0 max-w-sm flex-1">
        <Field label="Найти пункт или район">
          <Input type="search" value={search} onChange={event => setSearch(event.target.value)} />
        </Field>
      </div>
      {search && <Button size="icon" variant="ghost" aria-label="Сбросить поиск" onClick={() => setSearch("")}><X size={18} /></Button>}
      <Button variant="ghost" size="sm" className="ml-auto" onClick={refresh}><RefreshCw size={16} />Обновить</Button>
    </div>
    <Alert message={error} />
    <p role="status" className="mb-3 text-sm text-muted-foreground">{items.length ? `Направлений · ${items.length}` : "Нет подходящих направлений."}</p>
    <ul className="divide-y divide-border border-y border-border">
      {items.map(row => <li key={row.id} className="flex flex-wrap items-center gap-2 px-4 py-4 sm:gap-5 sm:px-6">
        <div className="w-full [overflow-wrap:anywhere] sm:flex-1">
          <h2 className="font-extrabold">{row.name}</h2>
          <p className="text-sm text-muted-foreground">{row.district}</p>
        </div>
        <span className="flex items-center gap-1 text-sm text-muted-foreground"><MapPin size={16} />{row.lat}°, {row.lng}°</span>
        <Button className="ml-auto sm:w-34" variant="secondary" size="sm" disabled={!!pending}
          onClick={() => toggle(row)}>{row.active ? <><EyeOff size={16} />Скрыть</> : <><Eye size={16} />Включить</>}</Button>
      </li>)}
    </ul>
  </>;
}

export function Desk({ initialRoutes = false }: { initialRoutes?: boolean }) {
  const [version, setVersion] = useState(0);
  const [routes, setRoutes] = useState(initialRoutes);
  const { data, error } = useList<Direction[]>("directions", version);
  const refresh = () => setVersion(v => v + 1);
  const tab = "inline-flex min-h-12 items-center gap-2 border-b-2 border-transparent text-sm font-bold text-muted-foreground aria-pressed:border-primary aria-pressed:text-primary";
  return <div>
    <main className="shop-width pb-12">
      <nav aria-label="Кабинет диспетчера" className="mt-3 flex flex-wrap gap-x-5 border-b border-border sm:mt-4 sm:gap-x-8">
        <button className={tab} aria-pressed={!routes} onClick={() => setRoutes(false)}><CalendarDays size={18} />Расписание</button>
        <button className={tab} aria-pressed={routes} onClick={() => setRoutes(true)}><Route size={18} />Направления</button>
        <Link href="/staff/assistant" prefetch={false} className={tab + " hover:text-primary sm:ml-auto"}>
          <MessageCircle size={18} />Помощник
        </Link>
      </nav>
      <Alert message={error} />
      {routes ? <Directions rows={data ?? []} refresh={refresh} />
        : <Schedule directions={data ?? []} version={version} refresh={refresh} />}
    </main>
  </div>;
}
