"use client";

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Copy, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Props = ({ token: string; allowOpen?: boolean; readToken?: never }
  | { token?: never; allowOpen?: never; readToken: (signal: AbortSignal) => Promise<string> })
  & { leadingAction?: ReactNode; description?: string };

// Не рендерим секрет в href или value. Для ручного копирования заполняем
// свойство поля только по запросу; фрагмент не участвует в HTTP-запросе.
export function ShareLink({ token, allowOpen = false, readToken, leadingAction, description }: Props) {
  const [manualUrl, setManualUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => {
    pending.current?.abort();
    pending.current = null;
  }, []);
  const manual = useCallback((field: HTMLInputElement | null) => {
    if (!field || !manualUrl) return;
    field.value = manualUrl;
    field.focus();
    field.select();
  }, [manualUrl]);

  async function share(copy: boolean) {
    if (pending.current) return;
    const operation = new AbortController();
    pending.current = operation;
    const active = () => pending.current === operation && !operation.signal.aborted;
    setBusy(true);
    setCopied(false);
    setError(false);
    setManualUrl("");
    try {
      const capability = readToken ? await readToken(operation.signal) : token;
      if (!active()) return;
      if (!capability) throw new Error("Ссылка недоступна.");
      const url = location.origin + "/track#" + capability;
      if (copy) {
        try {
          await navigator.clipboard.writeText(url);
          if (active()) setCopied(true);
          return;
        } catch { /* Буфер обмена недоступен: выдаём выделяемое поле. */ }
      }
      if (active()) setManualUrl(url);
    } catch {
      if (active()) setError(true);
    } finally {
      if (active()) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  function open() {
    // Нативный переход не передаёт фрагмент в запросе и не сохраняет его в кэше роутера Next.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    location.assign("/track#" + token);
  }

  const actionClass = (leadingAction ? "rounded-full px-4 " : "") + "aria-disabled:cursor-progress aria-disabled:opacity-60";
  return <div className="grid min-w-0 gap-2">
    <div className={leadingAction ? "flex flex-wrap items-center gap-2 sm:gap-3" : "flex flex-wrap gap-2"}>
      {leadingAction}
      {allowOpen && <Button variant="secondary" size="sm" onClick={open}>
        Отследить заявку <ArrowUpRight aria-hidden size={17} />
      </Button>}
      <Button variant={leadingAction ? "default" : "outline"} size="sm" aria-disabled={busy} className={actionClass}
        onClick={() => void share(true)}>
        <Copy aria-hidden size={16} />Скопировать ссылку
      </Button>
      {!manualUrl && <Button variant="link" size="sm" aria-disabled={busy} className={actionClass}
        onClick={() => void share(false)}>Показать ссылку</Button>}
    </div>
    {description && <p className="mt-1 text-sm leading-5 text-muted-foreground">{description}</p>}
    {busy && <p role="status" className="text-sm text-muted-foreground">Получаем ссылку…</p>}
    {copied && <p role="status" className="text-sm text-primary">Ссылка скопирована.</p>}
    {error && <p role="alert" className="text-sm text-destructive">Не удалось получить ссылку. Повторите попытку.</p>}
    {manualUrl && <label className="grid min-w-0 max-w-xl gap-1 text-sm font-semibold">
      Скопируйте ссылку вручную
      <Input readOnly ref={manual} autoComplete="off" spellCheck={false} onFocus={e => e.target.select()} />
    </label>}
  </div>;
}
