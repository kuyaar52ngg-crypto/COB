import Link from "next/link";
import { ArrowRight, ArrowUpRight, CalendarDays, Package } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { productForm, units } from "@/components/admin/product-schema";
import { flightSchema } from "@/components/dispatcher/validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AdminAgentDraft, AdminAgentFlightFields, AdminAgentMutation, AdminAgentProductFields } from "@/lib/admin-agent";
import { departureAt, formatDateTime, formatMoney, formatUnit, formatVolume, formatWeight } from "@/lib/format";

export type Draft = AdminAgentDraft;
type FlightDraft = Extract<Draft, { action: "createFlight" }>;
type ProductDraft = Extract<Draft, { action: "createProduct" }>;
export type Destination = FlightDraft["direction"];
type ProductFields = AdminAgentProductFields;
export type DraftFields = AdminAgentFlightFields | ProductFields;

const select = "h-11 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-base aria-invalid:border-destructive";

function productFields({ name, price, weight, volume, unit, inside, insideUnit, available }: ProductDraft): ProductFields {
  return { name, price, weight, volume, unit, inside, insideUnit, available };
}

function Fact({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return <div className={"min-w-0" + (wide ? " col-span-2" : "")}>
    <dt className="text-xs font-bold text-muted-foreground">{label}</dt>
    <dd className="mt-1 text-sm font-extrabold wrap-anywhere sm:text-base">{children}</dd>
  </div>;
}

function Route({ name }: { name: string }) {
  return <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
    Якутск <ArrowRight aria-hidden size={16} className="shrink-0 text-primary" />
    <span className="min-w-0 wrap-anywhere">{name}</span>
  </span>;
}

export function DraftDetails({ draft }: { draft: Draft }) {
  if (draft.action === "createFlight") {
    const departure = departureAt(draft.date, draft.time);
    return <dl className="grid gap-3.5 rounded-xl border border-border bg-secondary/70 p-4 sm:p-5">
      <Fact label="Маршрут"><Route name={draft.direction.name} /></Fact>
      <Fact label="Район">{draft.direction.district}</Fact>
      <Fact label="Отправление по Якутску">
        <time dateTime={departure.toISOString()}>{formatDateTime(departure)}</time>
      </Fact>
    </dl>;
  }
  const parsed = productForm.safeParse(productFields(draft));
  const item = parsed.success ? parsed.data : null;
  return <dl className="grid grid-cols-2 gap-x-3 gap-y-3.5 rounded-xl border border-border bg-secondary/70 p-4 sm:p-5">
    <Fact label="Название" wide>{draft.name}</Fact>
    <Fact label="Цена единицы">{item ? formatMoney(item.price) : `${draft.price} ₽`}</Fact>
    <Fact label="Единица продажи">{draft.unit}</Fact>
    <Fact label="Масса единицы">{item ? formatWeight(item.weight) : `${draft.weight} кг`}</Fact>
    <Fact label="Объём единицы">{item ? formatVolume(item.volume) : `${draft.volume} м³`}</Fact>
    <Fact label="Внутри">{formatUnit(Number(draft.inside), draft.insideUnit)}</Fact>
    <Fact label="Видимость">{draft.available ? "На витрине" : "Скрыт с витрины"}</Fact>
  </dl>;
}

type ControlAttrs = { id: string; name: string; "aria-invalid"?: true; "aria-describedby"?: string };
function Field({ name, title, error, children }: {
  name: string; title: string; error?: string; children: (attrs: ControlAttrs) => ReactNode;
}) {
  const id = "agent-field-" + name;
  return <div className="grid min-w-0 content-start gap-1.5">
    <label htmlFor={id} className="text-sm font-bold">{title}</label>
    {children({ id, name, "aria-invalid": error ? true : undefined, "aria-describedby": error ? id + "-error" : undefined })}
    {error && <p id={id + "-error"} className="text-sm font-semibold text-destructive">{error}</p>}
  </div>;
}

type EditProps = {
  draft: Draft;
  directions: Destination[];
  busy: boolean;
  expired: boolean;
  fieldErrors?: Record<string, string>;
  onChange: () => void;
  onCancel: () => void;
  onCheck: (fields: DraftFields) => void;
};

export function DraftEditor({ draft, directions, busy, expired, fieldErrors, onChange, onCancel, onCheck }: EditProps) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || expired) return;
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? "");
    const data: DraftFields = draft.action === "createFlight"
      ? { directionId: value("directionId"), date: value("date"), time: value("time") }
      : {
        name: value("name"), price: value("price"), weight: value("weight"), volume: value("volume"),
        unit: value("unit") as ProductFields["unit"], inside: value("inside"),
        insideUnit: value("insideUnit") as ProductFields["insideUnit"], available: fields.has("available"),
      };
    const result = draft.action === "createFlight" ? flightSchema.safeParse(data) : productForm.safeParse(data);
    if (!result.success) {
      const messages = Object.fromEntries(result.error.issues.map(issue => [String(issue.path[0]), issue.message]));
      setErrors(messages);
      const field = event.currentTarget.elements.namedItem(String(result.error.issues[0]?.path[0]));
      if (field instanceof HTMLElement) field.focus();
      return;
    }
    setErrors({});
    onCheck(data);
  }

  const error = (name: string) => errors[name] ?? fieldErrors?.[name];
  const targetList = draft.action === "createFlight" && !directions.some(item => item.id === draft.direction.id)
    ? [...directions, draft.direction] : directions;
  return <form noValidate onSubmit={submit} onChange={() => { setErrors({}); onChange(); }}>
    <fieldset disabled={busy || expired} className="grid min-w-0 gap-3.5">
      <legend className="sr-only">Поля черновика</legend>
      {draft.action === "createFlight" ? <>
        <Field name="directionId" title="Пункт назначения" error={error("directionId")}>{attrs =>
          <select {...attrs} className={select} defaultValue={draft.direction.id} required>
            {targetList.map(route => <option key={route.id} value={route.id}>{route.name} · {route.district}</option>)}
          </select>}
        </Field>
        <div className="grid gap-3.5 min-[410px]:grid-cols-2">
          <Field name="date" title="Дата отправления" error={error("date")}>{attrs =>
            <Input {...attrs} type="date" defaultValue={draft.date} required className="px-2 sm:px-3" />}
          </Field>
          <Field name="time" title="Время по Якутску" error={error("time")}>{attrs =>
            <Input {...attrs} type="time" step={60} defaultValue={draft.time} required />}
          </Field>
        </div>
      </> : <>
        <Field name="name" title="Название товара" error={error("name")}>{attrs =>
          <Input {...attrs} defaultValue={draft.name} maxLength={100} required />}
        </Field>
        <p className="text-sm text-muted-foreground">Цена, масса и объём относятся к одной единице продажи целиком.</p>
        <div className="grid gap-3.5 min-[400px]:grid-cols-2">
          <Field name="unit" title="Единица продажи" error={error("unit")}>{attrs =>
            <select {...attrs} className={select} defaultValue={draft.unit}>
              {units.map(unit => <option key={unit}>{unit}</option>)}
            </select>}
          </Field>
          <Field name="price" title="Цена, ₽" error={error("price")}>{attrs =>
            <Input {...attrs} inputMode="decimal" defaultValue={draft.price} maxLength={20} required />}
          </Field>
          <Field name="weight" title="Масса, кг" error={error("weight")}>{attrs =>
            <Input {...attrs} inputMode="decimal" defaultValue={draft.weight} maxLength={20} required />}
          </Field>
          <Field name="volume" title="Объём, м³" error={error("volume")}>{attrs =>
            <Input {...attrs} inputMode="decimal" defaultValue={draft.volume} maxLength={20} required />}
          </Field>
          <Field name="inside" title="Количество внутри" error={error("inside")}>{attrs =>
            <Input {...attrs} inputMode="numeric" defaultValue={draft.inside} maxLength={6} required />}
          </Field>
          <Field name="insideUnit" title="Что внутри" error={error("insideUnit")}>{attrs =>
            <select {...attrs} className={select} defaultValue={draft.insideUnit}>
              {units.map(unit => <option key={unit}>{unit}</option>)}
            </select>}
          </Field>
        </div>
        <label className="flex min-h-11 items-center gap-3 rounded-xl bg-secondary px-3 py-2 text-sm font-bold">
          <input type="checkbox" name="available" defaultChecked={draft.available} className="size-5 shrink-0 accent-primary" />
          Показать товар на витрине после создания
        </label>
      </>}
      {Object.keys(errors).length > 0 && <p role="alert" className="text-sm font-bold text-destructive">Проверьте поля черновика.</p>}
    </fieldset>
    <div className="mt-4 flex flex-wrap gap-2">
      <Button type="submit" className="rounded-full" disabled={busy || expired}>Проверить правки</Button>
      <Button variant="ghost" className="rounded-full" disabled={busy} onClick={onCancel}>Отменить правки</Button>
    </div>
  </form>;
}

export function recordLink(action: Draft["action"]) {
  return action === "createFlight" ? { href: "/dispatcher", label: "Открыть расписание" }
    : { href: "/admin#admin-products", label: "Открыть каталог" };
}

export function CreatedRecord({ draft, record }: { draft: Draft; record: AdminAgentMutation }) {
  const { href, label } = recordLink(record.action);
  return <div>
    <div className="flex items-start gap-3 rounded-xl border border-border bg-secondary/70 p-4 sm:p-5">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
        {record.action === "createFlight" ? <CalendarDays size={19} aria-hidden /> : <Package size={19} aria-hidden />}
      </span>
      <div className="min-w-0 wrap-anywhere">
        {record.action === "createFlight" && draft.action === "createFlight" ? <>
          <p className="font-extrabold"><Route name={draft.direction.name} /></p>
          <p className="mt-1 text-sm text-muted-foreground">
            <time dateTime={record.departureAt}>{formatDateTime(record.departureAt)}</time> · по Якутску
          </p>
        </> : record.action === "createProduct" && <>
          <p className="font-extrabold">{record.name}</p>
          <p className="mt-1 text-sm text-muted-foreground">{record.available ? "Товар на витрине." : "Товар скрыт с витрины."}</p>
        </>}
      </div>
    </div>
    <Link href={href} prefetch={false} className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-primary hover:underline">
      {label}<ArrowUpRight size={16} aria-hidden />
    </Link>
  </div>;
}
