"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, Link2, Package, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Issue, Result, TrackedOrder, Tracking } from "@/lib/contracts";
import { formatDateTime } from "@/lib/format";
import { parseTrackingToken } from "@/lib/tracking-link";
import { ShareLink } from "./share";
import { Shipment, stages } from "./shipment";

async function read<T>(path: string, signal: AbortSignal): Promise<Result<T>> {
  const response = await fetch(path, { cache: "no-store", referrerPolicy: "no-referrer", signal });
  const result: Result<T> = await response.json();
  if (typeof result?.ok !== "boolean" || (result.ok ? !response.ok : !result.error)) {
    throw new Error("Ответ сервера не распознан.");
  }
  return result;
}

async function shareToken(path: string, signal: AbortSignal) {
  const response = await fetch(path, {
    method: "POST", cache: "no-store", referrerPolicy: "origin", headers: { "Content-Type": "application/json" },
    body: "{}", signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  });
  const result: Result<{ token: string }> = await response.json();
  if (!response.ok || !result?.ok || parseTrackingToken(result.data.token)?.kind !== "owner") {
    throw new Error("Ссылка недоступна.");
  }
  return result.data.token;
}

function useOwnedTracking<T>(path: string) {
  const [result, setResult] = useState<Result<T>>();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void read<T>(path, AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)])).then(data => {
      if (!controller.signal.aborted) setResult(data);
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ ok: false, error: {
        code: "NETWORK", message: "Не удалось загрузить отправления. Проверьте подключение и повторите попытку.",
      } });
    });
    return () => controller.abort();
  }, [path, version]);
  function refresh() {
    setResult(undefined);
    setVersion(v => v + 1);
  }
  return { result, refresh };
}

function OwnerTitle({ focus = false }: { focus?: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) heading.current?.focus();
  }, [focus]);
  return <h1 ref={heading} tabIndex={-1}
    className="text-[clamp(2.25rem,6vw,4.5rem)] leading-[1.08] font-bold tracking-[-.055em] text-balance">
    Мои отправления
  </h1>;
}

export function OwnerWaiting() {
  return <div className="mx-auto max-w-6xl">
    <OwnerTitle />
    <p role="status" className="mt-5 text-muted-foreground">Загружаем отправления…</p>
  </div>;
}

function OwnerProblem({ error, refresh }: { error: Issue; refresh: () => void }) {
  return <div className="grid justify-items-start gap-3 py-4">
    <p role="alert" className="text-destructive">{error.message}</p>
    {error.code === "UNAUTHORIZED" || error.code === "FORBIDDEN"
      ? <Button className="rounded-full" asChild><Link href="/login?next=/track&expired=1">Войти снова</Link></Button>
      : <Button className="rounded-full" variant="outline" onClick={refresh}>Повторить</Button>}
  </div>;
}

function OwnedShipment({ id, back, openLink }: { id: string; back?: () => void; openLink: () => void }) {
  const path = "/api/account/orders/" + encodeURIComponent(id);
  const { result, refresh } = useOwnedTracking<Tracking>(path + "/tracking");
  return <div className="mx-auto max-w-6xl">
    <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
      {back
        ? <Button variant="link" className="px-0" onClick={back}><ArrowLeft size={17} aria-hidden />Все отправления</Button>
        : <p className="font-bold text-primary">Мои отправления</p>}
      <Button variant="link" className="px-0" onClick={openLink}><Link2 size={16} aria-hidden />Открыть по ссылке</Button>
    </div>
    {!result ? <p role="status" className="text-muted-foreground">Загружаем статус…</p> : result.ok ? <>
      <Shipment data={result.data} focus={Boolean(back)} />
      <section aria-label="Действия с отправлением" className="mt-8 min-w-0 border-t border-border pt-6">
        <ShareLink
          leadingAction={<Button variant="outline" size="sm" className="rounded-full px-4" onClick={refresh}>
            <RefreshCw size={16} aria-hidden />Обновить статус
          </Button>}
          description="Тот, у кого есть ссылка, увидит маршрут, статус и историю без ваших контактов."
          readToken={signal => shareToken(path + "/link", signal)}
        />
      </section>
    </> : <OwnerProblem error={result.error} refresh={refresh} />}
  </div>;
}

function OrderCard({ order, open }: { order: TrackedOrder; open: (id: string) => void }) {
  const { title, Icon } = stages[order.status];
  return <li className="min-w-0 rounded-2xl border border-border bg-white/55 p-4 sm:p-6">
    <p className="mb-1 text-sm font-semibold text-muted-foreground">{order.number}</p>
    <h2 className="mb-3 text-xl font-bold tracking-tight wrap-anywhere sm:text-2xl">Якутск → {order.destination}</h2>
    <p className="mb-2 flex items-center gap-2 text-sm font-bold text-primary"><Icon size={16} aria-hidden />{title}</p>
    <p className="text-sm text-muted-foreground"><time dateTime={order.departureAt}>{formatDateTime(order.departureAt)}</time> по Якутску</p>
    <Button variant="outline" className="mt-5 rounded-full" onClick={() => open(order.id)}>
      Открыть статус <span className="sr-only"> · {order.destination}, {order.number}</span><ArrowUpRight size={16} aria-hidden />
    </Button>
  </li>;
}

export function OwnerTracker({ openLink }: { openLink: () => void }) {
  const { result, refresh } = useOwnedTracking<TrackedOrder[]>("/api/account/orders");
  const [selected, setSelected] = useState<string>();
  const [backToList, setBackToList] = useState(false);
  const orders = result?.ok ? result.data : [];
  const id = selected ?? (orders.length === 1 ? orders[0].id : undefined);
  if (id) return <OwnedShipment key={id} id={id} openLink={openLink}
    back={orders.length > 1 ? () => {
      setBackToList(true);
      setSelected(undefined);
      refresh();
    } : undefined} />;
  return <div className="mx-auto max-w-6xl">
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3 sm:mb-9">
      <OwnerTitle focus={backToList} />
      <Button variant="link" onClick={openLink} className="px-0"><Link2 size={16} aria-hidden />Открыть по ссылке</Button>
    </div>
    {!result ? <p role="status" className="text-muted-foreground">Загружаем отправления…</p>
      : !result.ok ? <OwnerProblem error={result.error} refresh={refresh} /> : orders.length ? (
      <ul aria-label="Ваши отправления" className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {orders.map(order => <OrderCard key={order.id} order={order} open={setSelected} />)}
      </ul>
    ) : <section className="grid max-w-xl justify-items-start gap-3 rounded-2xl border border-dashed border-input/70 p-5 sm:p-8">
      <Package size={30} strokeWidth={1.6} aria-hidden className="text-primary" />
      <h2 className="text-xl font-bold tracking-tight">Отправлений пока нет</h2>
      <p className="text-muted-foreground">Заявка появится здесь после подтверждения.</p>
      <Button className="mt-2 rounded-full" asChild><Link href="/">Оформить доставку</Link></Button>
    </section>}
  </div>;
}
