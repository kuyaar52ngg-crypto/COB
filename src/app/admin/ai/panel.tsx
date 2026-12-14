"use client";

import { useState } from "react";
import { CheckCircle2, CircleOff, KeyRound, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ModelCatalog, Provider } from "@/server/ai/provider";
import type { AICommand, AISettingsRecord } from "@/server/ai/settings";

const names = { openrouter: "OpenRouter", openai: "OpenAI" };
const envNames = { openrouter: "OPENROUTER_API_KEY", openai: "OPENAI_API_KEY" };
const select = "mt-2 min-h-12 w-full min-w-0 truncate rounded-xl border border-input bg-white px-3 text-base font-medium disabled:bg-muted";
const field = "block min-w-0 text-sm font-bold";

export function AISettingsPanel({ initial, keys }: {
  initial: AISettingsRecord; keys: Record<Provider, boolean>;
}) {
  const [saved, setSaved] = useState(initial);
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
    setProvider(value);
    setText(value === saved.provider ? saved.textModel : null);
    setVision(value === saved.provider ? saved.visionModel : null);
    setCatalog(undefined);
    setAgreed(false);
    setNotice("");
    setError("");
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
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-10">
      <section aria-label="Выбор моделей" className="min-w-0 space-y-5">
        <label className={field}>Провайдер
          <select className={select} value={provider} disabled={!!pending}
            onChange={event => choose(event.target.value as Provider)}>
            <option value="openrouter">OpenRouter</option>
            <option value="openai">OpenAI</option>
          </select>
        </label>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm">
            <p className="flex items-center gap-2 font-bold"><KeyRound size={16} />
              {keys[provider] ? "Ключ задан на сервере" : "Нет ключа на сервере"}
            </p>
            <p className="mt-1 text-muted-foreground">Переменная: <code className="[overflow-wrap:anywhere]">{envNames[provider]}</code></p>
          </div>
          <Button variant="secondary" disabled={!!pending || !keys[provider]}
            onClick={() => apply({ action: "models", provider })}>
            <RefreshCw size={16} className={pending === "models" ? "motion-safe:animate-spin" : ""} />
            {pending === "models" ? "Загружаем…" : catalog ? "Обновить список" : "Загрузить модели"}
          </Button>
        </div>
        {!keys[provider] && <p className="text-sm text-muted-foreground">
          Добавьте ключ в переменные окружения сервера и перезапустите приложение. На Vercel нужна новая публикация.
        </p>}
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
        <Button disabled={!canSave || !!pending}
          onClick={() => apply({ action: "save", provider, textModel, visionModel, revision: saved.revision })}>
          {pending === "save" ? "Сохраняем…" : saved.enabled ? "Сохранить и отключить ИИ" : "Сохранить выбор"}
        </Button>
      </section>

      <section aria-label="Сохранённые настройки" className="min-w-0 rounded-2xl bg-muted p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-xl font-extrabold">
          {active ? <CheckCircle2 size={22} className="text-emerald-700" /> : <CircleOff size={22} />}
          {active ? "ИИ включён" : saved.enabled ? "ИИ без ключа" : "ИИ выключен"}
        </h2>
        <dl className="mt-5 grid gap-3 border-b border-border pb-5 text-sm [overflow-wrap:anywhere]">
          <div><dt className="text-muted-foreground">Провайдер</dt><dd className="font-bold">{names[saved.provider]}</dd></div>
          <div><dt className="text-muted-foreground">Помощник</dt><dd className="font-bold">{saved.textModel ?? "Не выбран"}</dd></div>
          <div><dt className="text-muted-foreground">Фото груза</dt><dd className="font-bold">{saved.visionModel ?? "Не выбрана модель"}</dd></div>
        </dl>
        <p className="mt-5 text-sm">
          Провайдер может списывать деньги за каждый запрос. Автоматического перехода на другую модель нет.
        </p>
        {saved.enabled
          ? <Button className="mt-4" variant="outline" disabled={!!pending}
              onClick={() => apply({ action: "disable", revision: saved.revision })}>Отключить ИИ</Button>
          : !saved.textModel && !saved.visionModel
            ? <p className="mt-3 text-sm font-bold">Сначала выберите и сохраните хотя бы одну модель.</p>
            : <>
              <label className="mt-4 flex items-start gap-3 text-sm font-semibold">
                <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary" checked={agreed}
                  disabled={!!pending || dirty || !keys[saved.provider]} onChange={event => setAgreed(event.target.checked)} />
                Разрешаю отправлять запросы выбранным моделям по тарифам провайдера
              </label>
              <Button className="mt-4" disabled={!!pending || !agreed || dirty || !keys[saved.provider]}
                onClick={() => apply({ action: "enable", revision: saved.revision, acceptCharges: true })}>
                Включить ИИ
              </Button>
            </>}
      </section>
    </div>
    <div className="mt-5 text-sm font-bold">
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <p role="status">{pending ? "Проверяем настройки…" : notice}</p>
    </div>
  </>;
}
