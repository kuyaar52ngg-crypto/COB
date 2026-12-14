"use client";

import { useCallback, useState } from "react";
import { Copy, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// Не рендерим секрет в href или value. Для ручного копирования заполняем
// свойство поля только по запросу; фрагмент не участвует в HTTP-запросе.
export function ShareLink({ token, allowOpen = false }: { token: string; allowOpen?: boolean }) {
  const manual = useCallback((field: HTMLInputElement | null) => {
    if (!field) return;
    field.value = location.origin + "/track#" + token;
    field.focus();
    field.select();
  }, [token]);
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);
  function reveal() {
    setShow(true);
    setCopied(false);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(location.origin + "/track#" + token);
      setCopied(true);
      setShow(false);
    } catch {
      reveal();
    }
  }
  function open() {
    // Нативный переход не передаёт фрагмент в запросе и не сохраняет его в кэше роутера Next.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    location.assign("/track#" + token);
  }
  return <div className="grid min-w-0 gap-2">
    <div className="flex flex-wrap gap-2">
      {allowOpen && <Button variant="secondary" size="sm" onClick={open}>
        Отследить заявку <ArrowUpRight size={17} />
      </Button>}
      <Button variant="outline" size="sm" onClick={copy}><Copy size={16} />Скопировать ссылку</Button>
      {!show && <Button variant="link" size="sm" onClick={reveal}>Показать ссылку</Button>}
    </div>
    {copied && <p role="status" className="text-sm text-primary">Ссылка скопирована.</p>}
    {show && <label className="grid min-w-0 gap-1 text-sm font-semibold">
      Скопируйте ссылку вручную
      <Input readOnly ref={manual} autoComplete="off" spellCheck={false} onFocus={e => e.target.select()} />
    </label>}
  </div>;
}
