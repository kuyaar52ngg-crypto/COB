"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { ArrowRight, Link2, Link2Off, LockKeyhole, MapPin, Package, RefreshCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { tokenFromFragment } from "@/lib/tracking-link";
import type { Result, Tracking } from "@/lib/contracts";
import { OwnerTracker, OwnerWaiting } from "./owner";
import { Shipment } from "./shipment";

function Lookup({ token, refresh, changeLink, openOwned }: {
  token: string; refresh: () => void; changeLink: () => void; openOwned?: () => void;
}) {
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
  if (!result) return <p role="status" className="my-12 flex items-center justify-center gap-3 font-semibold">
    <RefreshCw aria-hidden size={18} className="motion-safe:animate-spin" />Загружаем статус…
  </p>;
  const invalid = !result.ok && result.error.code === "NOT_FOUND";
  const ErrorIcon = invalid ? Link2Off : WifiOff;
  return <div className="mx-auto max-w-6xl">
    {result.ok ? <Shipment data={result.data} /> : (
      <div className="mx-auto max-w-xl py-8 text-center">
        <ErrorIcon aria-hidden className="mx-auto mb-4 size-9 text-muted-foreground" strokeWidth={1.5} />
        <h1 className="text-3xl font-extrabold tracking-tight">{invalid ? "Проверьте ссылку" : "Статус недоступен"}</h1>
        <p role="alert" className="mt-3 text-base leading-relaxed">{result.error.message}</p>
      </div>
    )}
    <div className={"flex flex-wrap items-center gap-2 " +
      (result.ok ? "mt-8 border-t border-border pt-6" : "justify-center")}>
      {!invalid && <Button variant={result.ok ? "outline" : "default"} onClick={refresh}>
        <RefreshCw aria-hidden size={16} />Обновить статус
      </Button>}
      <Button variant={invalid ? "default" : "link"} onClick={changeLink}>Другая ссылка</Button>
      {openOwned && <Button variant="link" onClick={openOwned}>Мои отправления</Button>}
    </div>
  </div>;
}

function subscribe(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

function PasteLink({ ready, returning, openOwned }: {
  ready: boolean; returning: boolean; openOwned?: () => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const [error, setError] = useState(false);
  function open(event: FormEvent) {
    event.preventDefault();
    try {
      const url = new URL(field.current!.value.trim(), location.origin);
      if (url.origin === location.origin && url.pathname === "/track" && !url.username && !url.password
        && !url.search && tokenFromFragment(url.hash)) {
        location.hash = url.hash;
        return;
      }
    } catch { /* Ошибка ввода, исходный текст не показываем. */ }
    setError(true);
    field.current?.focus();
  }
  return <form className="mx-auto max-w-2xl pt-[clamp(1rem,8vh,6rem)]" onSubmit={open}>
    <div aria-hidden className="mx-auto mb-6 flex w-fit items-center gap-2 text-primary">
      <Package size={29} strokeWidth={1.6} />
      <svg width="94" height="32" fill="none" stroke="currentColor" viewBox="0 0 94 32">
        <path d="M2 21C22 21 24 5 42 5S56 26 74 26Q87 26 92 16" strokeDasharray="3 5" strokeLinecap="round" strokeWidth="1.75" />
      </svg>
      <MapPin size={29} strokeWidth={1.6} />
    </div>
    <h1 className="text-center text-[clamp(2rem,6.7vw,4.75rem)] leading-[1.1] font-extrabold tracking-[-.06em]">
      Отследить груз
    </h1>
    <p id="tracking-hint" className="mx-auto mt-4 max-w-md text-center leading-relaxed text-muted-foreground">
      Скопируйте ссылку из подтверждения заявки. По одному номеру узнать статус нельзя.
    </p>
    <div className="mt-8 grid min-w-0 gap-2.5 sm:grid-cols-[minmax(0,1fr)_auto]">
      <label htmlFor="tracking-link" className="text-sm font-bold sm:col-span-2">Персональная ссылка</label>
      <div className="relative min-w-0">
        <Link2 aria-hidden size={19} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted-foreground" />
        <Input id="tracking-link" ref={field} type="text" inputMode="url" placeholder="Вставьте ссылку на заявку"
          className="h-14 bg-white pl-11" disabled={!ready} autoFocus={returning}
          maxLength={1024} spellCheck={false} autoComplete="off" autoCapitalize="off"
          aria-invalid={error} aria-describedby={error ? "tracking-error" : "tracking-hint"} onChange={() => setError(false)} />
      </div>
      <Button type="submit" size="lg" className="min-h-14" disabled={!ready}>Показать статус <ArrowRight aria-hidden size={18} /></Button>
      {error && <p id="tracking-error" role="alert" className="text-sm font-semibold text-destructive sm:col-span-2">
        Вставьте полную ссылку из подтверждения или запросите новую у диспетчера.
      </p>}
    </div>
    <p className="mt-5 flex items-start justify-center gap-2 text-sm leading-5 text-muted-foreground">
      <LockKeyhole aria-hidden size={15} className="mt-0.5 shrink-0" />
      Маршрут и статус видны каждому, у кого есть ссылка.
    </p>
    {openOwned && <Button variant="link" className="mx-auto mt-3 flex" onClick={openOwned} disabled={!ready}>
      Мои отправления
    </Button>}
  </form>;
}

export function Tracker({ customer }: { customer: boolean }) {
  // Until the client can read the fragment and handle submit, leave the SSR form inert.
  const hash = useSyncExternalStore(subscribe, () => location.hash, () => null);
  const [version, setVersion] = useState(0);
  const [returning, setReturning] = useState(false);
  const [showPaste, setShowPaste] = useState(false);
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => { if (event.persisted) setVersion(v => v + 1); };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);
  function openPaste() {
    setReturning(true);
    setShowPaste(true);
    if (location.hash) location.hash = "";
  }
  function openOwned() {
    setShowPaste(false);
    if (location.hash) location.hash = "";
  }
  // A fragment always indicates an explicit shared view, even with a customer session.
  if (hash) {
    const token = tokenFromFragment(hash) ?? "";
    return <Lookup key={version + hash} token={token} refresh={() => setVersion(v => v + 1)}
      changeLink={openPaste} openOwned={customer ? openOwned : undefined} />;
  }
  if (customer && !showPaste) {
    return hash === null ? <OwnerWaiting /> : <OwnerTracker key={version} openLink={openPaste} />;
  }
  return <PasteLink ready={hash !== null} returning={returning} openOwned={customer ? openOwned : undefined} />;
}
