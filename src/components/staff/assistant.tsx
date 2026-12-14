"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowLeft, ArrowRight, ArrowUp, CalendarDays, ChartPie, Copy, MessageCircle, Plus, Settings2, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Result } from "@/lib/contracts";
import { destinations, HISTORY_LIMIT, QUESTION_LIMIT, type StaffReply } from "@/lib/staff-assistant";

const actions = [
  { icon: ChartPie, text: "Сводка по заявкам" },
  { icon: Truck, text: "Где мало места?" },
  { icon: CalendarDays, text: "Ближайшие рейсы" },
  { icon: MessageCircle, text: "Черновик ответа клиенту" },
  { icon: Settings2, text: "Как настроить AI?", admin: true },
];

const subscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

type Turn = { id: number; question: string; reply: StaffReply };

function ResponseBubble({ reply }: { reply: StaffReply }) {
  const [copied, setCopied] = useState("");
  const [href, label] = destinations[reply.link];
  return <div className="max-w-2xl text-[15px] leading-relaxed [overflow-wrap:anywhere]">
    <p className="mb-2 text-xs font-bold text-muted-foreground">
      {reply.draft ? "Черновик · не отправлен" : "Помощник смены"} · {reply.source === "ai" ? "с AI" : "без AI"}
    </p>
    {!!reply.facts?.length && <ul aria-label="Данные сервиса" className="mb-3 divide-y divide-border rounded-xl bg-muted px-4 text-sm">
      {reply.facts.map((fact, i) => <li key={i} className="py-3 whitespace-pre-line first:font-extrabold">{fact}</li>)}
    </ul>}
    <p className="whitespace-pre-line">{reply.text}</p>
    <div className="flex flex-wrap items-center gap-x-4">
      {reply.draft && <Button size="sm" variant="secondary" className="my-2" onClick={async () => {
        try {
          await navigator.clipboard.writeText(reply.text);
          setCopied("Скопировано");
        } catch { setCopied("Выделите текст и скопируйте вручную."); }
      }}><Copy size={16} />Скопировать текст</Button>}
      {copied && <span role="status" className="text-sm">{copied}</span>}
      <Link href={href} prefetch={false} className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-primary hover:underline">
        {label}<ArrowRight size={16} />
      </Link>
    </div>
  </div>;
}

export function StaffAssistant({ admin }: { admin: boolean }) {
  const ready = useSyncExternalStore(subscribe, clientReady, serverReady);
  const [messages, setMessages] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (pending || messages.length || error) end.current?.scrollIntoView({ block: "nearest" });
  }, [pending, messages, error]);

  function reset() {
    active.current?.abort();
    active.current = null;
    setText("");
    setPending("");
    setError("");
    setMessages([]);
    input.current?.focus();
  }

  async function ask(value: string) {
    const question = value.trim();
    if (!ready || !question || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(question);
    setText("");
    setError("");
    try {
      const history = messages.slice(-HISTORY_LIMIT).map(turn => turn.question);
      const response = await fetch("/api/staff/assistant", {
        method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
        body: JSON.stringify({ question, history }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
      });
      const result: Result<StaffReply> = await response.json();
      if (controller.signal.aborted) return;
      if (response.status === 401 || response.status === 403) {
        reset();
        window.location.replace("/login");
        return;
      }
      if (result.ok && response.ok) {
        const turn = { id: ++sequence.current, question, reply: result.data };
        setMessages(previous => [...previous.slice(-19), turn]);
      } else {
        setError(result.ok ? "Попробуйте ещё раз." : result.error.message);
        setText(question);
      }
    } catch {
      if (controller.signal.aborted) return;
      setError("Нет ответа от сервиса. Проверьте подключение и повторите вопрос.");
      setText(question);
    } finally {
      if (active.current === controller) {
        active.current = null;
        setPending("");
        input.current?.focus({ preventScroll: true });
      }
    }
  }

  const userStyle = "ml-auto w-fit max-w-[90%] rounded-2xl rounded-br-sm bg-secondary px-4 py-3 text-[15px] whitespace-pre-line text-secondary-foreground [overflow-wrap:anywhere]";
  return <main className="shop-width flex min-h-[calc(100dvh-5rem)] max-w-3xl flex-col">
    <div className="flex flex-wrap items-center justify-between gap-1 py-3 sm:py-5">
      <Link href={admin ? "/admin" : "/dispatcher"} prefetch={false}
        className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-muted-foreground hover:text-primary">
        <ArrowLeft size={17} />{admin ? "Администрирование" : "Расписание"}
      </Link>
      <Button variant="ghost" size="sm" disabled={!ready} onClick={reset}><Plus size={17} />Новый чат</Button>
    </div>
    <section className="my-auto py-5 sm:py-8">
      <div className="mb-4 flex items-center gap-3">
        <span aria-hidden className="size-10 shrink-0 rounded-full bg-[radial-gradient(circle_at_30%_22%,#d0fcf5,#1799aa_38%,#2c67d1_70%,#113f8b)]" />
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Помощник смены</h1>
      </div>
      {!messages.length && !pending && <p className="max-w-xl text-muted-foreground">
        Проверю рейсы и заявки, помогу составить ответ. Данные не меняю и сообщения не отправляю.
      </p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {actions.filter(item => admin || !item.admin).map(({ icon: Icon, text: title }) =>
          <Button key={title} variant="outline" size="sm" className="min-w-0 shrink border-border" disabled={!ready || !!pending}
            onClick={() => void ask(title)}><Icon size={16} className="text-primary" />{title}</Button>)}
      </div>
    </section>
    <div role="log" aria-label="Диалог" aria-live="polite" className="space-y-6">
      {messages.map(turn => <div key={turn.id} className="space-y-4">
        <p className={userStyle}>{turn.question}</p>
        <ResponseBubble reply={turn.reply} />
      </div>)}
      {pending && <div className="space-y-4">
        <p className={userStyle}>{pending}</p>
        <p role="status" className="text-sm text-muted-foreground">Готовлю ответ…</p>
      </div>}
    </div>
    {error && <p role="alert" className="py-2 text-sm font-semibold text-destructive">{error}</p>}
    <div ref={end} className="h-2 scroll-mb-48" />
    <form className="sticky bottom-0 mt-auto bg-white pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]"
      onSubmit={event => { event.preventDefault(); void ask(text); }}>
      <div className="flex items-end gap-2 rounded-2xl border border-input p-2 focus-within:border-ring">
        <textarea ref={input} aria-label="Вопрос помощнику" aria-describedby="chat-hint" rows={2} maxLength={QUESTION_LIMIT}
          value={text} onChange={event => setText(event.target.value)} readOnly={!ready || !!pending} autoComplete="off"
          className="min-w-0 flex-1 resize-none rounded-lg p-2 text-base placeholder:text-muted-foreground"
          placeholder="Например, что с рейсами в Тикси?"
          onKeyDown={event => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void ask(text);
            }
          }} />
        <Button type="submit" size="icon" aria-label="Отправить вопрос" disabled={!ready || !text.trim() || !!pending}>
          <ArrowUp size={20} />
        </Button>
      </div>
      <p id="chat-hint" className="mt-2 text-xs leading-relaxed text-muted-foreground">
        Для проверки заявки укажите её номер. Не вводите контакты и ключи. AI видит только готовые вопросы без данных заявок.
      </p>
    </form>
  </main>;
}
