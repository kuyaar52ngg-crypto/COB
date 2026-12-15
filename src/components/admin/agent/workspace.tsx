"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarDays, Check, ClipboardList, LoaderCircle, Package, Pencil, Sparkles, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type Ref } from "react";
import { Button } from "@/components/ui/button";
import { ADMIN_AGENT_PROMPT_LIMIT, type AdminAgentDraftResponse, type AdminAgentMutation } from "@/lib/admin-agent";
import type { Issue, Result } from "@/lib/contracts";
import { YAKUTSK } from "@/lib/format";
import { CreatedRecord, DraftDetails, DraftEditor, recordLink, type Destination, type Draft, type DraftFields } from "./draft";

const productExample = "Добавь товар «Чай чёрный». Единица продажи — коробка; внутри 10 пачек. Цена 500 ₽, масса 2 кг, объём 0,01 м³. Не показывай на витрине.";
const panel = "min-w-0 rounded-2xl border border-border bg-white/60 p-4 sm:p-6";
const meta = "mb-2 text-xs font-extrabold tracking-[.11em] uppercase text-primary";
const title = "scroll-mt-24 text-xl font-extrabold tracking-[-.035em] text-pretty sm:text-2xl";
const quiet = "text-sm leading-relaxed text-muted-foreground";
const button = "max-w-full rounded-full px-4 py-2 whitespace-normal";
const link = "inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-bold text-primary underline-offset-4 hover:underline";

const deadline = new Intl.DateTimeFormat("ru-RU", { timeZone: YAKUTSK, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const subscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

type Phase = { kind: "empty" } | AdminAgentDraftResponse | { kind: "created"; draft: Draft; record: AdminAgentMutation; retried: boolean };
type Step = "generate" | "correct" | "confirm";
type Problem = { pane: "request" | "result"; issue: Issue };
type FocusTarget = "prompt" | "heading" | "requestProblem";
const activeMessages: Record<Step, string> = {
  generate: "Готовим черновик…",
  correct: "Проверяем правки…",
  confirm: "Создаём запись в COB…",
};
const network: Issue = { code: "NETWORK", message: "Нет ответа сервера. Проверьте соединение и повторите попытку." };
const uncertainIssue: Issue = { code: "UNVERIFIED", message: "Не получили итог. Возможно, запись уже создана." };
const expiredIssue: Issue = { code: "EXPIRED", message: "Срок черновика истёк. Подготовьте новый." };

async function api<T>(step: Step, body: object, signal: AbortSignal): Promise<Result<T>> {
  const path = step === "confirm" ? "confirm" : "draft";
  try {
    const response = await fetch("/api/admin/agent/" + path, {
      method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: AbortSignal.any([signal, AbortSignal.timeout(25_000)]),
    });
    const result = await response.json() as Result<T> | null;
    if (response.ok && result?.ok === true && typeof result.data === "object" && result.data) return result;
    if (result?.ok === false && typeof result.error?.code === "string" && typeof result.error?.message === "string") return result;
  } catch {
    // No JSON response does not tell us whether the confirm request committed.
  }
  return { ok: false, error: network };
}

function Notice({ children, focusRef }: { children: ReactNode; focusRef?: Ref<HTMLDivElement> }) {
  return <div ref={focusRef} tabIndex={focusRef ? -1 : undefined} role="alert"
    className="flex scroll-mt-24 items-start gap-2.5 rounded-xl border border-destructive/30 bg-white/80 px-3 py-3 text-sm font-semibold leading-relaxed wrap-anywhere text-destructive">
    <TriangleAlert size={17} aria-hidden className="mt-0.5 shrink-0" />
    <div className="min-w-0">{children}</div>
  </div>;
}

export function AgentWorkspace({ directions, flightExample }: { directions: Destination[]; flightExample: string | null }) {
  const router = useRouter();
  const ready = useSyncExternalStore(subscribe, clientReady, serverReady);
  const [prompt, setPrompt] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "empty" });
  const [problem, setProblem] = useState<Problem>();
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState<Step>();
  const [uncertain, setUncertain] = useState(false);
  const [mustEditToken, setMustEditToken] = useState("");
  const [unusableToken, setUnusableToken] = useState("");
  const [expiredToken, setExpiredToken] = useState("");
  const controller = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const requestProblem = useRef<HTMLDivElement>(null);
  const focus = useRef<FocusTarget | null>(null);
  const draft = phase.kind === "draft" ? phase.draft : null;
  const expired = !!draft && expiredToken === draft.token;
  const unusable = !!draft && (unusableToken === draft.token || expired);
  const mustEdit = !!draft && mustEditToken === draft.token;
  const promptLocked = phase.kind === "draft" || phase.kind === "created";
  const record = draft && recordLink(draft.action);

  useEffect(() => () => { controller.current?.abort(); }, []);
  useEffect(() => {
    if (!draft) return;
    const ms = Date.parse(draft.expiresAt) - Date.now();
    const timer = setTimeout(() => setExpiredToken(draft.token), Math.max(0, ms));
    return () => clearTimeout(timer);
  }, [draft]);
  useEffect(() => {
    if (pending || !focus.current) return;
    const next = focus.current;
    focus.current = null;
    (next === "prompt" ? input.current : next === "requestProblem" ? requestProblem.current : heading.current)?.focus();
  }, [phase, pending, problem, editing]);

  function reset() {
    if (controller.current) return;
    focus.current = "prompt";
    setPhase({ kind: "empty" });
    setPrompt("");
    setProblem(undefined);
    setEditing(false);
    setUncertain(false);
    setMustEditToken("");
    setUnusableToken("");
    setExpiredToken("");
  }

  function example(text: string) {
    if (!ready || promptLocked || controller.current) return;
    setPrompt(text);
    setProblem(undefined);
    input.current?.focus();
  }

  function report(pane: Problem["pane"], issue: Issue) {
    focus.current = pane === "request" ? "requestProblem" : "heading";
    setProblem({ pane, issue });
  }

  async function request<T>(step: Step, body: object, done: (result: Result<T>) => void) {
    if (!ready || controller.current) return;
    const active = new AbortController();
    controller.current = active;
    setProblem(undefined);
    setPending(step);
    const result = await api<T>(step, body, active.signal);
    if (active.signal.aborted) return;
    try {
      done(result);
    } finally {
      controller.current = null;
      setPending(undefined);
    }
  }

  function generate() {
    if (!ready || controller.current || promptLocked || prompt.trim().length < 3) return;
    setPhase({ kind: "empty" });
    void request<AdminAgentDraftResponse>("generate", { prompt: prompt.trim() }, result => {
      if (result.ok && (result.data.kind === "question" || result.data.kind === "draft")) {
        focus.current = "heading";
        setPhase(result.data);
      } else report("request", result.ok ? network : result.error);
    });
  }

  function stillValid() {
    if (!draft || controller.current || unusable) return false;
    if (Date.parse(draft.expiresAt) <= Date.now()) {
      setExpiredToken(draft.token);
      report("result", uncertain ? uncertainIssue : expiredIssue);
      return false;
    }
    return true;
  }

  function correct(fields: DraftFields) {
    if (!draft || !editing || uncertain || !stillValid()) return;
    void request<AdminAgentDraftResponse>("correct", { correction: { token: draft.token, fields } }, result => {
      if (result.ok && result.data.kind === "draft" && result.data.draft.action === draft.action) {
        focus.current = "heading";
        setPhase(result.data);
        setMustEditToken("");
        setEditing(false);
      } else {
        const issue = result.ok ? network : result.error;
        if (issue.code === "CONFLICT" && !Object.keys(issue.fields ?? {}).length) setUnusableToken(draft.token);
        report("result", issue);
      }
    });
  }

  function confirm() {
    if (!draft || editing || mustEdit || !stillValid()) return;
    void request<AdminAgentMutation>("confirm", { token: draft.token }, result => {
      if (result.ok && result.data.action === draft.action) {
        focus.current = "heading";
        setUncertain(false);
        setPhase({ kind: "created", draft, record: result.data, retried: uncertain });
        router.refresh();
        return;
      }
      const issue = result.ok ? network : result.error;
      if (issue.code === "NETWORK" || issue.code === "UNAVAILABLE") {
        setUncertain(true);
        report("result", uncertainIssue);
        return;
      }
      if (issue.code === "CONFLICT" || issue.code === "VALIDATION") {
        if (!uncertain && Object.keys(issue.fields ?? {}).length) setMustEditToken(draft.token);
        else setUnusableToken(draft.token);
      }
      report("result", issue);
    });
  }

  function edit(value: boolean) {
    if (controller.current || uncertain || (value && unusable)) return;
    focus.current = "heading";
    setEditing(value);
  }

  const requestIssue = problem?.pane === "request" ? problem.issue : undefined;
  const resultIssue = problem?.pane === "result" ? problem.issue : undefined;
  const isFlight = draft?.action === "createFlight";
  const headingText = phase.kind === "created"
    ? (phase.record.action === "createFlight" ? "Рейс" : "Товар") + (phase.retried ? " сохранён" : " создан")
    : draft ? editing ? "Правка черновика" : isFlight ? "Черновик рейса" : "Черновик товара"
    : phase.kind === "question" ? "Нужно уточнение" : "Предпросмотр";

  return <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.07fr)_minmax(0,.93fr)]">
    <p role="status" className="sr-only">{pending ? activeMessages[pending] : ""}</p>
    <section aria-labelledby="agent-request" className={panel}>
      <p className={meta}>01 / Запрос</p>
      <h2 id="agent-request" className={title}>{promptLocked ? "Исходный запрос" : "Что нужно добавить?"}</h2>
      {promptLocked ? <>
        <details className="mt-3 rounded-xl border border-border bg-secondary/55 px-3.5 sm:px-4">
          <summary className="min-h-11 cursor-pointer rounded-lg py-3 text-sm font-bold">Текст запроса</summary>
          <p className="pb-3.5 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">{prompt}</p>
        </details>
        <p className={"mt-3 " + quiet}>
          {phase.kind === "created" ? "Запрос обработан." : uncertain || unusable
            ? "Посмотрите результат в карточке черновика."
            : "Изменить результат можно в полях черновика."}
        </p>
      </> : <>
        <p className={"mt-1.5 " + quiet}>Один новый рейс или один товар за запрос.</p>
        <form onSubmit={event => { event.preventDefault(); generate(); }} className="mt-4">
          <label htmlFor="agent-prompt" className="sr-only">Задание для агента</label>
          <textarea id="agent-prompt" ref={input} rows={5} maxLength={ADMIN_AGENT_PROMPT_LIMIT} value={prompt}
            autoComplete="off" spellCheck={false}
            readOnly={!ready || !!pending}
            aria-describedby="agent-privacy"
            onChange={event => {
              setPrompt(event.target.value);
              if (requestIssue) setProblem(undefined);
            }}
            className="block w-full min-w-0 scroll-mt-24 resize-y rounded-xl border border-input bg-background px-3.5 py-3 text-base leading-relaxed read-only:bg-muted/60 sm:px-4"
            placeholder="Опишите рейс или товар своими словами." />
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Примеры запросов">
            {flightExample && <Button variant="secondary" size="sm" className={button} disabled={!ready || !!pending}
              onClick={() => example(flightExample)}><CalendarDays size={16} aria-hidden />Пример рейса</Button>}
            <Button variant="secondary" size="sm" className={button} disabled={!ready || !!pending}
              onClick={() => example(productExample)}><Package size={16} aria-hidden />Пример товара</Button>
          </div>
          <p id="agent-privacy" className={"mt-4 " + quiet}>
            Текст запроса отправляется выбранному провайдеру. Не добавляйте личные данные и ключи.
          </p>
          {requestIssue && <div className="mt-3">
            <Notice focusRef={requestProblem}>
              <p>{requestIssue.message}</p>
              {["AI_DISABLED", "AI_UNCONFIGURED", "AI_UNAVAILABLE"].includes(requestIssue.code) &&
                <Link href="/admin/ai" prefetch={false} className={link}>Открыть настройки ИИ<ArrowRight size={15} aria-hidden /></Link>}
              {["UNAUTHORIZED", "FORBIDDEN"].includes(requestIssue.code) &&
                <Link href="/login" prefetch={false} className={link}>Войти в кабинет<ArrowRight size={15} aria-hidden /></Link>}
            </Notice>
          </div>}
          <Button type="submit" className={button + " mt-4 max-[370px]:w-full"} disabled={!ready || !!pending || prompt.trim().length < 3}>
            {pending === "generate" ? <LoaderCircle size={17} aria-hidden className="motion-safe:animate-spin" />
              : <Sparkles size={17} aria-hidden />}
            {pending === "generate" ? "Готовим черновик…" : "Подготовить черновик"}
          </Button>
        </form>
      </>}
    </section>

    <section aria-labelledby="agent-result" className={panel} aria-busy={!!pending}>
      <p className={meta}><span aria-hidden>02 / </span>{phase.kind === "created" ? "Результат" : "Проверка"}</p>
      <h2 id="agent-result" ref={heading} tabIndex={-1} className={title + " w-fit max-w-full"}>{headingText}</h2>
      <div className="mt-4">
        {phase.kind === "empty" && <div className="rounded-xl border border-dashed border-input/75 bg-secondary/50 p-4 sm:p-5">
          <ClipboardList className="mb-3 text-primary" size={26} aria-hidden />
          <p className="font-extrabold">{pending ? "Агент составляет черновик" : "Здесь появится черновик"}</p>
          <p className={"mt-1 " + quiet}>Агент заполнит поля, но ничего не добавит в COB без вашего подтверждения.</p>
        </div>}
        {phase.kind === "question" && <>
          <p className="rounded-xl bg-secondary px-4 py-3.5 text-sm leading-relaxed wrap-anywhere text-secondary-foreground">{phase.message}</p>
          <p className={"mt-3 " + quiet}>Добавьте детали в исходный запрос и отправьте его ещё раз.</p>
          <Button variant="secondary" className={button + " mt-3"} onClick={() => input.current?.focus()}>
            <Pencil size={16} aria-hidden />Дополнить запрос
          </Button>
        </>}
        {draft && <>
          {!editing ? <DraftDetails draft={draft} /> : <DraftEditor key={draft.token} draft={draft} directions={directions} busy={!!pending}
            expired={unusable} fieldErrors={resultIssue?.fields} onCheck={correct} onCancel={() => edit(false)}
            onChange={() => { if (resultIssue) setProblem(undefined); }} />}
          {(resultIssue || uncertain || unusable) && <div className="mt-3">
            <Notice>
              {resultIssue && <p>{resultIssue.message}</p>}
              {!resultIssue && unusable && !uncertain && <p>{expiredIssue.message}</p>}
              {uncertain && <p>{unusable
                ? "Прежде чем создавать заново, проверьте, есть ли запись в COB."
                : "Повторите подтверждение этого же черновика или проверьте, есть ли запись в COB."}</p>}
              {(uncertain || unusable) && record && <Link href={record.href} prefetch={false} className={link}>{record.label}<ArrowRight size={15} aria-hidden /></Link>}
              {resultIssue && ["UNAUTHORIZED", "FORBIDDEN"].includes(resultIssue.code) && <Link href="/login" prefetch={false} className={link}>
                Войти в кабинет<ArrowRight size={15} aria-hidden />
              </Link>}
            </Notice>
          </div>}
          {!editing && !uncertain && !unusable && <p id="agent-confirm-hint" className={"mt-3 " + quiet}>
            {mustEdit ? "Исправьте поля черновика перед подтверждением." : <>
              {isFlight ? "После подтверждения рейс появится в расписании."
                : draft.available ? "После подтверждения товар сразу появится на витрине." : "Товар будет создан скрытым с витрины."}
              {" "}Подтвердите до <time dateTime={draft.expiresAt}>{deadline.format(new Date(draft.expiresAt))}</time> по Якутску.
            </>}
          </p>}
          {!editing && <div className="mt-4 flex flex-wrap gap-2">
            {!unusable && <Button className={button} disabled={!ready || !!pending || mustEdit} onClick={confirm}
              aria-describedby={!uncertain ? "agent-confirm-hint" : undefined}>
              {pending === "confirm" ? <LoaderCircle size={17} aria-hidden className="motion-safe:animate-spin" />
                : <Check size={17} aria-hidden />}
              {pending === "confirm" ? "Создаём…" : uncertain ? "Повторить подтверждение"
                : isFlight ? "Подтвердить и создать рейс" : "Подтвердить и создать товар"}
            </Button>}
            {!uncertain && !unusable && <Button variant="secondary" className={button} disabled={!!pending} onClick={() => edit(true)}>
              <Pencil size={16} aria-hidden />Изменить поля
            </Button>}
            <Button variant="ghost" className={button} disabled={!!pending} onClick={reset}>
              {uncertain ? "Я проверил запись, начать заново" : unusable ? "Новый запрос" : "Отбросить черновик"}
            </Button>
          </div>}
          {editing && unusable && <Button variant="secondary" className={button + " mt-3"} disabled={!!pending} onClick={reset}>Новый запрос</Button>}
        </>}
        {phase.kind === "created" && <>
          <CreatedRecord draft={phase.draft} record={phase.record} />
          <Button variant="secondary" className={button + " mt-2"} onClick={reset}>Новый запрос</Button>
        </>}
      </div>
    </section>
  </div>;
}
