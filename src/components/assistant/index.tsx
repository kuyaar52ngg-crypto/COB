"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowRight, MessageCircleQuestionMark } from "lucide-react";
import type { Cart, Result } from "@/lib/contracts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_QUESTION_LENGTH, assistantCart, localHelp, topics, type AssistantAnswer, type Topic } from "./topics";

const topicList = Object.keys(topics) as Topic[];
const actionText = { fare: "К расчёту", flight: "Посмотреть дату", cargo: "К своему грузу" } as const;

export function Assistant({ cart, checkout, openCart }: {
  cart: Cart; checkout: boolean; openCart: () => void; openCatalog: () => void;
}) {
  const router = useRouter();
  const inputId = useId();
  const active = useRef<AbortController>(null);
  const jump = useRef<Topic>(null);
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<AssistantAnswer>();
  const [busy, setBusy] = useState(false);

  useEffect(() => () => active.current?.abort(), []);

  function toggle(show: boolean) {
    if (!show) {
      active.current?.abort();
      active.current = null;
      setBusy(false);
    }
    setOpen(show);
  }

  async function ask(text: string, topic?: Topic) {
    if (!text.trim()) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setAnswer(undefined);
    setBusy(true);
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6500)]),
        body: JSON.stringify({ question: text, cart: assistantCart(cart) }),
      });
      const result: Result<AssistantAnswer> = await response.json();
      if (!response.ok || !result.ok) throw new Error("Справка недоступна.");
      if (active.current === controller) setAnswer(result.data);
    } catch {
      if (active.current === controller) setAnswer(localHelp(topic));
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void ask(question);
  }

  function navigate(topic: Topic) {
    if (topic === "flight" && (!checkout || !cart.items.length)) {
      router.push("/schedule");
      return;
    }
    if (checkout && topic === "fare") {
      const details = document.getElementById("tariff-details");
      if (details instanceof HTMLDetailsElement) {
        details.open = true;
        details.querySelector("summary")?.focus();
        return;
      }
    }
    if (checkout && topic === "cargo") {
      const cargo = document.getElementById("add-cargo");
      if (cargo) {
        cargo.focus();
        return;
      }
    }
    openCart();
  }

  return <Dialog open={open} onOpenChange={toggle}>
    <div className="shop-width pb-10">
      <DialogTrigger asChild>
        <Button variant="outline">
          <MessageCircleQuestionMark size={18} aria-hidden />Помощник по доставке
        </Button>
      </DialogTrigger>
    </div>
    <DialogContent
      className="top-auto bottom-0 left-0 block max-h-[88dvh] w-full max-w-none translate-x-0 translate-y-0 rounded-t-2xl rounded-b-none pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:top-0 sm:right-0 sm:bottom-auto sm:left-auto sm:h-dvh sm:max-h-none sm:max-w-md sm:rounded-none"
      onCloseAutoFocus={event => {
        if (!jump.current) return;
        event.preventDefault();
        const topic = jump.current;
        jump.current = null;
        requestAnimationFrame(() => navigate(topic));
      }}>
      <DialogTitle className="pr-8 text-xl font-extrabold">Помощник по доставке</DialogTitle>
      <DialogDescription className="mt-1 text-sm text-muted-foreground">
        Подскажет, как считаем стоимость, выбираем рейс и оформляем свой груз.
      </DialogDescription>
      <div className="mt-5 grid gap-2">
        {topicList.map(topic => <Button key={topic} variant="outline"
          className="justify-between px-3 text-left whitespace-normal" onClick={() => void ask(topics[topic].question, topic)}>
          {topics[topic].question}<ArrowRight size={16} aria-hidden />
        </Button>)}
      </div>
      <form className="mt-5 grid gap-2" onSubmit={submit}>
        <Label htmlFor={inputId}>Свой вопрос</Label>
        <Input id={inputId} value={question} onChange={event => setQuestion(event.target.value)}
          autoComplete="off" maxLength={MAX_QUESTION_LENGTH} placeholder="Например, когда отправка?" />
        <p className="text-xs text-muted-foreground">Не вводите контакты и ссылки на заявки.</p>
        <Button type="submit" disabled={!question.trim() || busy} className="justify-self-start">Спросить</Button>
      </form>
      <div className="mt-5" aria-live="polite" aria-busy={busy}>
        {busy && <p className="text-sm text-muted-foreground" role="status">Готовим ответ…</p>}
        {answer && <div className="grid gap-2 rounded-lg bg-muted p-4 text-sm">
          <p className="font-bold">{answer.source === "ai" ? "AI-пояснение" : "Справка"}</p>
          <p>{answer.text}</p>
          {answer.detail && <p>{answer.detail}</p>}
          {answer.target && <Button variant="link" className="justify-self-start px-0"
            onClick={() => { jump.current = answer.target ?? null; toggle(false); }}>
            {actionText[answer.target]}<ArrowRight size={16} aria-hidden />
          </Button>}
        </div>}
      </div>
    </DialogContent>
  </Dialog>;
}
