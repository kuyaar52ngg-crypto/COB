"use client";

import { useState, type FormEvent } from "react";
import { Fuel, Route } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/shop/fields";
import type { Result } from "@/lib/contracts";
import { CAPACITY_CM3, formatMoney } from "@/lib/format";
import { fuelCost, tariffSchema, type DeliveryRoute, type DeliveryTariff, type Tariff } from "@/lib/pricing";

function draftFor(tariff: DeliveryTariff | null) {
  return {
    distanceKm: tariff ? String(tariff.distanceKm) : "",
    fuelPrice: tariff ? String(tariff.fuelPriceKop / 100).replace(".", ",") : "",
    consumption: tariff ? String(tariff.consumptionCentiL / 100).replace(".", ",") : "",
    enabled: tariff?.enabled ?? true,
  };
}

function Preview({ tariff, enabled }: { tariff?: Tariff; enabled: boolean }) {
  // Контрольная заявка: по массе 1%, по объёму 1,25%. Доставка по базе — 5 000 ₽.
  const supplement = !enabled ? 0 : tariff ? Number(fuelCost(tariff, 200_000, CAPACITY_CM3)) : null;
  return <aside className="grid min-w-0 gap-5 rounded-2xl border border-border bg-muted p-4 sm:p-7" aria-labelledby="example">
    <div>
      <h2 id="example" className="flex items-center gap-2 text-xl font-extrabold tracking-tight sm:text-2xl">
        <Fuel className="shrink-0 text-primary" size={20} aria-hidden /> Пример расчёта
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">40 кг и 0,20 м³ · 1,25% рейса по объёму</p>
    </div>
    <dl aria-live="polite" className="grid gap-3 border-t border-border pt-5 text-sm [&>div]:flex [&>div]:flex-wrap [&>div]:justify-between [&>div]:gap-x-3 [&_dd]:text-right [&_dd]:font-bold">
      {tariff && enabled && <div><dt>Топливо на весь рейс</dt><dd>{formatMoney(Number(fuelCost(tariff)))}</dd></div>}
      <div><dt>Базовая доставка</dt><dd>5 000 ₽</dd></div>
      <div><dt>Доля топлива в заявке</dt><dd>{supplement == null ? "—" : formatMoney(supplement)}</dd></div>
      <div className="border-t border-dashed border-input pt-4 text-xl font-extrabold tracking-tight text-primary"><dt>Доставка</dt><dd>{supplement == null ? "—" : formatMoney(500_000 + supplement)}</dd></div>
    </dl>
    <p className="text-sm leading-relaxed text-muted-foreground">
      {!enabled ? "Топливо не учитывается. Действует базовый тариф." : !tariff ? "Заполните три поля, чтобы увидеть доплату до сохранения."
        : "Заказчик оплачивает только свою долю топлива. Сравниваем доли от 4 000 кг и 16 м³ и берём большую долю."}
    </p>
  </aside>;
}

export function DeliveryEditor({ routes }: { routes: DeliveryRoute[] }) {
  const [rows, setRows] = useState(routes);
  const [id, setId] = useState(rows[0].id);
  const [drafts, setDrafts] = useState(() => new Map(rows.map(row => [row.id, draftFor(row.tariff)])));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const route = rows.find(row => row.id === id)!;
  const draft = drafts.get(id)!;
  const payload = { ...draft, revision: route.tariff?.revision ?? 0, directionId: id };
  const parsed = tariffSchema.safeParse(payload);

  function clearNotice() {
    setErrors({});
    setMessage(undefined);
  }

  function update(change: Partial<typeof draft>) {
    clearNotice();
    setDrafts(previous => new Map(previous).set(id, { ...draft, ...change }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    clearNotice();
    if (!parsed.success) {
      const issues: Record<string, string> = {};
      for (const issue of parsed.error.issues) issues[String(issue.path[0])] ??= issue.message;
      setErrors(issues);
      document.getElementById(Object.keys(issues)[0])?.focus();
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/admin/delivery", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        signal: AbortSignal.timeout(20_000),
      });
      const result: Result<DeliveryTariff> = await response.json();
      if (!result.ok) {
        setErrors(result.error.fields ?? {});
        setMessage({ ok: false, text: result.error.message });
        return;
      }
      setRows(rows.map(row => row.id === id ? { ...row, tariff: result.data } : row));
      setMessage({ ok: true, text: result.data.enabled ? "Тариф сохранён. Доплата за топливо включена." : "Тариф сохранён. Действует только базовый тариф." });
    } catch {
      setMessage({ ok: false, text: "Не удалось подтвердить сохранение. Проверьте подключение и обновите страницу." });
    } finally {
      setBusy(false);
    }
  }

  return <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-8">
    <form noValidate onSubmit={submit} className="min-w-0 rounded-2xl border border-border bg-white/55 p-4 sm:p-7 [&_input:not([type=checkbox])]:bg-white">
      <fieldset disabled={busy} className="grid min-w-0 gap-5">
        <label className="grid min-w-0 gap-2">
          <span className="flex items-center gap-2 text-sm font-bold"><Route size={18} className="text-primary" aria-hidden />Из Якутска в</span>
          <select className="h-12 w-full min-w-0 truncate rounded-xl border border-input bg-white px-3 font-bold" value={id}
            onChange={event => { setId(event.target.value); clearNotice(); }}>
            {rows.map(row => <option key={row.id} value={row.id}>
              {row.name}{!row.active ? " · скрыто" : ""}{row.tariff?.enabled ? " · с топливом" : ""}
            </option>)}
          </select>
          <span className="text-sm text-muted-foreground">{route.district} · Сейчас: {route.tariff?.enabled ? "с учётом топлива" : "базовый тариф"}</span>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field id="distanceKm" label="Расстояние по маршруту, км" inputMode="numeric" maxLength={5}
              value={draft.distanceKm} error={errors.distanceKm} onChange={e => update({ distanceKm: e.target.value })} />
            <p className="mt-1 text-sm text-muted-foreground">Укажите длину пути в одну сторону, а не по прямой на карте.</p>
          </div>
          <Field id="fuelPrice" label="Цена топлива, ₽/л" inputMode="decimal" maxLength={8}
            value={draft.fuelPrice} error={errors.fuelPrice} onChange={e => update({ fuelPrice: e.target.value })} />
          <Field id="consumption" label="Расход, л/100 км" inputMode="decimal" maxLength={6}
            value={draft.consumption} error={errors.consumption} onChange={e => update({ consumption: e.target.value })} />
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-muted px-3 py-2 text-sm font-bold">
          <input type="checkbox" checked={draft.enabled} className="size-5 shrink-0 accent-primary"
            onChange={e => update({ enabled: e.target.checked })} />Учитывать топливо в доставке
        </label>
        <p className="text-sm text-muted-foreground">Базовый тариф: 100 ₽/кг или 25 000 ₽/м³, что больше. Без настройки маршрута доплаты нет.</p>
        <Button type="submit" className="rounded-full sm:justify-self-start">{busy ? "Сохраняем…" : "Сохранить тариф"}</Button>
      </fieldset>
      {message && <p className={"mt-3 text-sm font-bold " + (message.ok ? "text-primary" : "text-destructive")}
        role={message.ok ? "status" : "alert"}>{message.text}</p>}
    </form>
    <Preview tariff={parsed.data} enabled={draft.enabled} />
  </div>;
}
