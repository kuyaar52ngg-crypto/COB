"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { CircleCheck, CircleX, RefreshCw, Truck, PackageCheck } from "lucide-react";
import { RouteMap } from "@/components/map";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/format";
import type { Result, Tracking } from "@/lib/contracts";

const stages = {
  confirmed: { title: "Подтверждена", Icon: CircleCheck },
  in_transit: { title: "В пути", Icon: Truck },
  delivered: { title: "Доставлена", Icon: PackageCheck },
  cancelled: { title: "Отменена", Icon: CircleX },
};

function Shipment({ data }: { data: Tracking }) {
  const { title, Icon } = stages[data.status];
  return <article className="mt-6 grid min-w-0 gap-7 border-t border-border pt-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-14">
    <div className="grid min-w-0 content-start gap-3">
      <p className="text-sm font-semibold text-muted-foreground">Заявка № {data.number}</p>
      <h2 className="flex items-center gap-2 text-2xl font-extrabold"><Icon className="text-primary" />{title}</h2>
      <p className="font-semibold wrap-anywhere">Якутск → {data.destination.name}</p>
      <p className="mb-2 text-sm">Отправление: {formatDateTime(data.departureAt)} по Якутску</p>
      <RouteMap destination={data.destination} status={data.status} />
    </div>
    <div>
      <h2 className="text-xl font-bold">История доставки</h2>
      <p className="mt-1 text-sm text-muted-foreground">Время Якутска</p>
      <ol className="mt-3">
        {data.events.map(event => <li key={event.status}
          className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-4">
          <span className="font-semibold">{stages[event.status].title}</span>
          <time className="text-sm text-muted-foreground" dateTime={event.at}>{formatDateTime(event.at)}</time>
        </li>)}
      </ol>
    </div>
  </article>;
}

function Lookup({ token, refresh }: { token: string; refresh: () => void }) {
  const [result, setResult] = useState<Result<Tracking>>();
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/track", {
          method: "POST", cache: "no-store", credentials: "omit", referrerPolicy: "origin",
          headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        });
        const data: Result<Tracking> = await response.json();
        if (!controller.signal.aborted) setResult(data);
      } catch {
        if (!controller.signal.aborted) setResult({ ok: false, error: {
          code: "NETWORK", message: "Не удалось загрузить статус. Проверьте соединение и повторите попытку.",
        } });
      }
    }
    void load();
    return () => controller.abort();
  }, [token]);
  if (!result) return <p role="status" className="my-6">Загружаем статус…</p>;
  return <>
    {result.ok ? <Shipment data={result.data} /> : <p role="alert" className="mt-6 text-destructive">{result.error.message}</p>}
    <div className="mt-5 flex flex-wrap gap-3">
      <Button variant="outline" onClick={refresh}><RefreshCw size={16} />Обновить статус</Button>
      <Button variant="link" onClick={() => { location.hash = ""; }}>Другая ссылка</Button>
    </div>
  </>;
}

function subscribe(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

function PasteLink() {
  const field = useRef<HTMLInputElement>(null);
  const [error, setError] = useState(false);
  function open(event: FormEvent) {
    event.preventDefault();
    try {
      const url = new URL(field.current!.value.trim(), location.origin);
      if (url.origin === location.origin && url.pathname === "/track" && !url.username && !url.password
        && !url.search && /^#[a-f0-9]{128}$/.test(url.hash)) {
        location.hash = url.hash;
        return;
      }
    } catch { /* Ошибка ввода, исходный текст не показываем. */ }
    setError(true);
    field.current?.focus();
  }
  return <form className="mt-7 grid max-w-xl gap-3" onSubmit={open}>
    <label htmlFor="tracking-link" className="font-bold">Персональная ссылка</label>
    <Input id="tracking-link" ref={field} type="text" placeholder="Вставьте ссылку на заявку"
      maxLength={1024} spellCheck={false} autoComplete="off" autoCapitalize="off"
      aria-invalid={error} aria-describedby="tracking-hint" onChange={() => setError(false)} />
    <p id="tracking-hint" className="text-sm text-muted-foreground">Ссылка доступна после подтверждения заявки. Одного номера недостаточно.</p>
    {error && <p role="alert" className="text-sm text-destructive">Вставьте полную ссылку из подтверждения или запросите новую у диспетчера.</p>}
    <Button type="submit" className="mt-1 justify-self-start">Показать статус</Button>
  </form>;
}

export function Tracker() {
  const hash = useSyncExternalStore(subscribe, () => location.hash, () => "");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => { if (event.persisted) setVersion(v => v + 1); };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);
  if (!hash) return <PasteLink />;
  const token = /^#[a-f0-9]{128}$/.test(hash) ? hash.slice(1) : "";
  return <Lookup key={version + token} token={token} refresh={() => setVersion(v => v + 1)} />;
}
