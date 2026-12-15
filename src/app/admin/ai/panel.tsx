"use client";

import { useRef, useState, type FormEvent } from "react";
import { CheckCircle2, CircleOff, KeyRound, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { ModelCatalog, Provider } from "@/server/ai/provider";
import type { AICommand, AISettingsRecord } from "@/server/ai/settings";

const names = { openrouter: "OpenRouter", openai: "OpenAI" };
const select = "mt-2 min-h-12 w-full min-w-0 truncate rounded-xl border border-input bg-white px-3 text-base font-medium disabled:border-border disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100";
const field = "block min-w-0 text-sm font-bold";

export function AISettingsPanel({ initial, initialKeys }: {
  initial: AISettingsRecord; initialKeys: Record<Provider, boolean>;
}) {
  const [saved, setSaved] = useState(initial);
  const [keys, setKeys] = useState(initialKeys);
  const [editingKey, setEditingKey] = useState(false);
  const [deletingKey, setDeletingKey] = useState(false);
  const keyInput = useRef<HTMLInputElement>(null);
  const [provider, setProvider] = useState(initial.provider);
  const [textModel, setText] = useState(initial.textModel);
  const [visionModel, setVision] = useState(initial.visionModel);
  const [catalog, setCatalog] = useState<ModelCatalog>();
  const [agreed, setAgreed] = useState(false);
  const [pending, setPending] = useState<AICommand["action"]>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const models = catalog?.models ?? [];
  const vision = models.filter(m => m.vision);
  const dirty = saved.provider !== provider || saved.textModel !== textModel || saved.visionModel !== visionModel;
  const canSave = dirty && !!(textModel || visionModel) && !!models.length;
  const active = saved.enabled && keys[saved.provider];

  function choose(value: Provider) {
    if (keyInput.current) keyInput.current.value = "";
    setEditingKey(false);
    setProvider(value);
    setText(value === saved.provider ? saved.textModel : null);
    setVision(value === saved.provider ? saved.visionModel : null);
    setCatalog(undefined);
    setAgreed(false);
    setNotice("");
    setError("");
  }

  function submitKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!keyInput.current || pending) return;
    const key = keyInput.current.value.trim();
    keyInput.current.value = "";
    if (!window.isSecureContext) {
      setError("Ввод ключа доступен только по HTTPS или на локальном компьютере.");
      return;
    }
    if (!/^[a-zA-Z0-9_.~-]{16,512}$/.test(key)) {
      setError("Проверьте формат ключа: от 16 до 512 символов, без пробелов.");
      return;
    }
    void apply({ action: "setKey", key, provider, revision: saved.revision });
  }

  async function apply(command: AICommand) {
    setPending(command.action);
    setNotice("");
    setError("");
    try {
      const result = await fetch("/api/admin/ai", {
        method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(command), signal: AbortSignal.timeout(25_000),
      });
      const data = await result.json();
      if (!result.ok) {
        setError(data.error ?? "Не удалось проверить настройки.");
        return;
      }
      if (command.action === "models") {
        const list: ModelCatalog = data;
        setCatalog(list);
        if (!list.models.some(m => m.id === textModel)) setText(null);
        if (!list.models.some(m => m.id === visionModel && m.vision)) setVision(null);
        if (list.models.length === 0) setError("Нет совместимых моделей. Проверьте права ключа или смените провайдера.");
        else setNotice("Доступно моделей: " + list.models.length + ".");
      } else if (command.action === "setKey" || command.action === "deleteKey") {
        setSaved(data.settings);
        setKeys(current => ({ ...current, [command.provider]: data.configured === true }));
        setCatalog(undefined);
        setEditingKey(false);
        setDeletingKey(false);
        setAgreed(false);
        setNotice(command.action === "setKey"
          ? "Ключ сохранён. Загрузите список моделей."
          : "Ключ удалён из COB.");
      } else {
        setSaved(data.settings);
        setAgreed(false);
        setNotice(command.action === "save" ? "Выбор сохранён. Внешние запросы пока отключены."
          : command.action === "enable" ? "Внешние запросы включены." : "Внешние запросы отключены.");
      }
    } catch {
      setError("Не удалось подтвердить результат. Обновите страницу, чтобы проверить настройки.");
    } finally {
      setPending(undefined);
    }
  }

  return <>
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-8">
      <section aria-label="Выбор моделей" className="min-w-0 space-y-5 rounded-2xl border border-border bg-white/55 p-4 sm:p-7">
        <label className={field}>Провайдер
          <select className={select} value={provider} disabled={!!pending}
            onChange={event => choose(event.target.value as Provider)}>
            <option value="openrouter">OpenRouter</option>
            <option value="openai">OpenAI</option>
          </select>
        </label>
        <div className="space-y-3 rounded-2xl border border-border bg-muted/65 p-3 sm:p-4">
          <p className="flex items-center gap-2 text-sm font-bold"><KeyRound size={16} aria-hidden />
            {keys[provider] ? "Ключ подключён" : "Нет доступного ключа"}
          </p>
          <p className="text-sm text-muted-foreground">
            COB хранит ключ в зашифрованном виде. После сохранения он больше не отображается.
          </p>
          {editingKey ? <form className="space-y-3" onSubmit={submitKey}>
            <label className={field}>Ключ {names[provider]}
              <Input ref={keyInput} type="password" className="mt-2" autoComplete="off" spellCheck={false}
                autoCapitalize="none" autoCorrect="off" maxLength={512} required disabled={!!pending} />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" className="rounded-full" disabled={!!pending}>Сохранить ключ</Button>
              <Button variant="ghost" className="rounded-full" disabled={!!pending} onClick={() => setEditingKey(false)}>Отмена</Button>
            </div>
          </form> : <div className="flex flex-wrap gap-2">
            <Button variant="secondary" className="rounded-full" disabled={!!pending} onClick={() => setEditingKey(true)}>
              {keys[provider] ? "Заменить ключ" : "Добавить ключ"}
            </Button>
            <Dialog open={deletingKey} onOpenChange={open => { if (!pending) setDeletingKey(open); }}>
              <DialogTrigger asChild><Button variant="ghost" className="rounded-full" disabled={!!pending}>Удалить ключ</Button></DialogTrigger>
              <DialogContent>
                <DialogTitle className="pr-8 text-lg font-extrabold">Удалить ключ {names[provider]}?</DialogTitle>
                <DialogDescription className="text-sm text-muted-foreground">
                  COB перестанет использовать этот ключ. Отозвать его у провайдера можно отдельно.
                  {provider === saved.provider && saved.enabled && " ИИ будет отключён до повторной настройки."}
                </DialogDescription>
                <div className="flex flex-wrap gap-2">
                  <DialogClose asChild><Button variant="outline" disabled={!!pending}>Отмена</Button></DialogClose>
                  <Button variant="destructive" disabled={!!pending} onClick={() => apply({
                    action: "deleteKey", provider, revision: saved.revision, confirmDelete: true,
                  })}>{pending === "deleteKey" ? "Удаляем…" : "Удалить из COB"}</Button>
                </div>
                {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}
              </DialogContent>
            </Dialog>
          </div>}
        </div>
        <div className="flex flex-wrap items-center gap-3 border-b border-border pb-5">
          <Button variant="secondary" className="max-w-full rounded-full px-4 disabled:opacity-75" disabled={!!pending || !keys[provider]}
            onClick={() => apply({ action: "models", provider })}>
            <RefreshCw size={16} className={pending === "models" ? "motion-safe:animate-spin" : ""} />
            {pending === "models" ? "Загружаем…" : catalog ? "Обновить список" : "Загрузить модели"}
          </Button>
        </div>
        {catalog?.general && <p className="text-sm text-amber-900">
          Ключ подтверждён. Провайдер вернул общий каталог: отдельные модели могут быть недоступны вашему аккаунту.
        </p>}
        <label className={field}>Помощник оператора и администратора
          <select className={select} value={textModel ?? ""} disabled={!!pending || !models.length}
            onChange={event => { setText(event.target.value || null); setAgreed(false); }}>
            <option value="">Не использовать модель</option>
            {!catalog && textModel && <option value={textModel}>{textModel}</option>}
            {models.map(m => <option key={m.id}>{m.id}</option>)}
          </select>
        </label>
        <label className={field}>Оценка груза по фото
          <select className={select} value={visionModel ?? ""} disabled={!!pending || !vision.length}
            onChange={event => { setVision(event.target.value || null); setAgreed(false); }}>
            <option value="">Не использовать модель</option>
            {!catalog && visionModel && <option value={visionModel}>{visionModel}</option>}
            {vision.map(m => <option key={m.id}>{m.id}</option>)}
          </select>
        </label>
        <p className="text-sm text-muted-foreground">
          {catalog && !vision.length ? "Нет моделей, принимающих изображения." : "Для фото доступны только модели с поддержкой изображений."}
        </p>
        <Button className="max-w-full rounded-full px-4 py-2 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100" disabled={!canSave || !!pending}
          onClick={() => apply({ action: "save", provider, textModel, visionModel, revision: saved.revision })}>
          {pending === "save" ? "Сохраняем…" : saved.enabled ? "Сохранить и отключить ИИ" : "Сохранить выбор"}
        </Button>
      </section>

      <section aria-label="Сохранённые настройки" className="min-w-0 rounded-2xl border border-border bg-muted p-4 sm:p-7">
        <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight sm:text-2xl">
          {active ? <CheckCircle2 size={22} className="text-primary" /> : <CircleOff size={22} />}
          {active ? "ИИ включён" : saved.enabled ? "ИИ без ключа" : "ИИ выключен"}
        </h2>
        <dl className="mt-5 grid gap-3 border-y border-border py-5 text-sm wrap-anywhere [&>div]:flex [&>div]:flex-wrap [&>div]:justify-between [&>div]:gap-x-3 [&_dd]:min-w-0">
          <div><dt className="text-muted-foreground">Провайдер</dt><dd className="font-bold">{names[saved.provider]}</dd></div>
          <div><dt className="text-muted-foreground">Помощник и ИИ-агент</dt><dd className="font-bold">{saved.textModel ?? "Не выбран"}</dd></div>
          <div><dt className="text-muted-foreground">Фото груза</dt><dd className="font-bold">{saved.visionModel ?? "Не выбрана модель"}</dd></div>
        </dl>
        <p className="mt-5 text-sm">
          Провайдер может списывать деньги за каждый запрос. Автоматического перехода на другую модель нет.
        </p>
        {saved.enabled
          ? <Button className="mt-4 rounded-full" variant="outline" disabled={!!pending}
              onClick={() => apply({ action: "disable", revision: saved.revision })}>Отключить ИИ</Button>
          : !saved.textModel && !saved.visionModel
            ? <p className="mt-3 text-sm font-bold">Сначала выберите и сохраните хотя бы одну модель.</p>
            : <>
              <label className="mt-4 flex min-h-11 cursor-pointer items-start gap-3 text-sm font-semibold">
                <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary" checked={agreed}
                  disabled={!!pending || dirty || !keys[saved.provider]} onChange={event => setAgreed(event.target.checked)} />
                Разрешаю отправлять запросы выбранным моделям по тарифам провайдера
              </label>
              <Button className="mt-4 rounded-full" disabled={!!pending || !agreed || dirty || !keys[saved.provider]}
                onClick={() => apply({ action: "enable", revision: saved.revision, acceptCharges: true })}>
                Включить ИИ
              </Button>
            </>}
      </section>
    </div>
    <div className="mt-5 text-sm font-bold">
      {error && !deletingKey && <p role="alert" className="text-destructive">{error}</p>}
      <p role="status">{pending ? "Проверяем настройки…" : notice}</p>
    </div>
  </>;
}
