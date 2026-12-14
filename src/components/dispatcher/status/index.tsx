"use client";

import { useState, type FormEvent } from "react";
import { Link2, PackageCheck, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ShareLink } from "@/components/tracking/share";
import type { Status } from "@/lib/contracts";
import { Alert, api } from "../shared";

type Props = { id: string; status: Status; departed: boolean; version: string; refresh: () => void };

function LinkDialog({ id, version, refresh }: Pick<Props, "id" | "version" | "refresh">) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [token, setToken] = useState("");
  function change(next: boolean) {
    if (saving) return;
    setMessage("");
    setOpen(next);
    if (!next && token) {
      setToken("");
      refresh();
    }
  }
  async function replace(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    const contact = new FormData(e.currentTarget).get("contact");
    setMessage("");
    setSaving(true);
    const result = await api<{ token: string }>("orders/" + id + "/link", { contact, version }, "POST", AbortSignal.timeout(15000));
    setSaving(false);
    if (result.ok) setToken(result.data.token);
    else setMessage(result.error.message);
  }
  return <Dialog open={open} onOpenChange={change}>
    <DialogTrigger asChild>
      <Button variant="ghost" size="sm"><Link2 size={16} />Заменить ссылку</Button>
    </DialogTrigger>
    <DialogContent>
      <DialogTitle className="pr-7 text-xl font-bold">{token ? "Новая ссылка" : "Заменить ссылку?"}</DialogTitle>
      <DialogDescription className="text-sm text-muted-foreground">{token
        ? "Скопируйте ссылку для заказчика. После закрытия она больше не отобразится."
        : "Сверьте контакт с заказчиком. После замены старая ссылка перестанет работать."}</DialogDescription>
      {token ? <>
        <ShareLink token={token} />
        <Button onClick={() => change(false)}>Готово</Button>
      </> : <form className="grid gap-4" onSubmit={replace}>
        <label className="grid gap-2 text-sm font-semibold">Контакт из заявки
          <Input required name="contact" autoComplete="off" maxLength={254} disabled={saving} />
        </label>
        <Alert message={message} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button disabled={saving} variant="outline" onClick={() => change(false)}>Назад</Button>
          <Button type="submit" disabled={saving}>{saving ? "Заменяем…" : "Подтвердить замену"}</Button>
        </div>
      </form>}
    </DialogContent>
  </Dialog>;
}

export function OrderActions({ id, status, departed, version, refresh }: Props) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const next = status === "confirmed" ? "in_transit" : "delivered";
  async function advance() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    const result = await api("orders/" + id + "/status", { status: next }, "POST", AbortSignal.timeout(15000));
    setBusy(false);
    if (result.ok) refresh();
    else setMessage(result.error.message);
  }
  return <>
    <LinkDialog id={id} version={version} refresh={refresh} />
    {departed && (status === "confirmed" || status === "in_transit") &&
      <Button variant="secondary" size="sm" disabled={busy} onClick={advance}>
        {status === "confirmed" ? <><Truck size={17} />Отметить в пути</> : <><PackageCheck size={17} />Отметить доставку</>}
      </Button>}
    <Alert message={message} />
  </>;
}
