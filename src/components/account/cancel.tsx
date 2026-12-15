"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogTitle, DialogDescription, DialogContent, DialogTrigger, DialogClose } from "@/components/ui/dialog";
import { retry, submitForm } from "./form";

export function Cancel({ id, number }: { id: string; number: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function cancel() {
    setPending(true);
    try {
      const message = await submitForm("/api/account/orders/" + encodeURIComponent(id) + "/cancel", {});
      if (message) setError(message);
      else {
        setOpen(false);
        router.refresh();
      }
    } catch {
      setError(retry);
    } finally {
      setPending(false);
    }
  }
  return <Dialog open={open} onOpenChange={next => { if (!pending) { setOpen(next); setError(null); } }}>
    <DialogTrigger asChild><Button variant="outline" className="rounded-full border-destructive text-destructive hover:bg-red-50">Отменить заявку</Button></DialogTrigger>
    <DialogContent className="rounded-[1.5rem]">
      <DialogTitle className="pr-6 text-2xl font-bold tracking-tight wrap-anywhere">Отменить заявку {number}?</DialogTitle>
      <DialogDescription>Место на рейсе освободится. Для повторной отправки нужно будет оформить новую заявку.</DialogDescription>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-3 [&_button]:rounded-full">
        <DialogClose asChild><Button variant="outline" disabled={pending}>Оставить</Button></DialogClose>
        <Button variant="destructive" disabled={pending} onClick={cancel}>Подтвердить отмену</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
