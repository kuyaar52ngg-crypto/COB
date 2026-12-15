"use client";
import { PointPicker } from "../map";

import { useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import type { z } from "zod";
import type { Direction, Flight, Issue } from "@/lib/contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Alert, api, Field } from "./shared";
import { directionSchema, flightSchema } from "./validation";

export const selectStyle = "h-11 w-full min-w-0 rounded-xl border border-input bg-white px-3 text-base font-medium aria-invalid:border-destructive";

function CreateDialog({ title, help, children }: {
  title: string; help: string; children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button size="sm" className="rounded-full sm:px-5"><Plus size={18} />{title}</Button></DialogTrigger>
    <DialogContent className="p-4 sm:p-6 [&_input]:bg-white">
      <DialogTitle className="pr-10 text-xl font-extrabold tracking-tight sm:text-2xl">{title}</DialogTitle>
      <DialogDescription className="text-sm text-muted-foreground">{help}</DialogDescription>
      {children(() => setOpen(false))}
    </DialogContent>
  </Dialog>;
}

function showErrors<K extends string>(error: Issue, keys: K[], mark: (key: K, message: string, focus: boolean) => void) {
  let focus = true;
  for (const key of keys) {
    const message = error.fields?.[key];
    if (message) {
      mark(key, message, focus);
      focus = false;
    }
  }
}

type FlightForm = z.output<typeof flightSchema>;

export function CreateFlight({ directions, directionId, saved }: {
  directions: Direction[]; directionId: string; saved: (values: FlightForm) => void;
}) {
  const { register, formState: { errors, isSubmitting }, handleSubmit, setError, reset } = useForm({
    resolver: zodResolver(flightSchema), defaultValues: { directionId, date: "", time: "" },
  });
  const active = directions.filter(entry => entry.active);
  return <CreateDialog title="Создать рейс" help="Один рейс по направлению в неделю, с понедельника по воскресенье.">
    {close => <form noValidate className="grid gap-4" onSubmit={handleSubmit(async input => {
      const result = await api<Flight>("flights", input);
      if (result.ok) {
        saved(input);
        reset();
        close();
      } else {
        setError("root", { message: result.error.message });
        showErrors<keyof FlightForm>(result.error, ["directionId", "date", "time"],
          (key, message, shouldFocus) => setError(key, { message }, { shouldFocus }));
      }
    })}>
      <Field label="Направление" error={errors.directionId?.message}>
        <select className={selectStyle} aria-invalid={!!errors.directionId} {...register("directionId")}>
          <option value="">Выберите пункт</option>
          {active.map(d => <option value={d.id} key={d.id}>{d.name}</option>)}
        </select>
      </Field>
      <Field label="Дата отправления" error={errors.date?.message}>
        <Input type="date" aria-invalid={!!errors.date} {...register("date")} />
      </Field>
      <Field label="Время по Якутску" error={errors.time?.message}>
        <Input type="time" aria-invalid={!!errors.time} {...register("time")} />
      </Field>
      {!active.length && <p>Сначала включите хотя бы одно направление.</p>}
      <Alert message={errors.root?.message ?? (Object.keys(errors).length ? "Проверьте данные рейса." : "")} />
      <Button type="submit" className="rounded-full" disabled={isSubmitting || !active.length}>Сохранить</Button>
    </form>}
  </CreateDialog>;
}

export function CreateDirection({ saved }: { saved: (name: string) => void }) {
  const { register, setValue, control, formState: { errors, isSubmitting }, handleSubmit, setError, reset } = useForm({
    resolver: zodResolver(directionSchema),
  });
  const [lat, lng] = useWatch({ control, name: ["lat", "lng"] });
  return <CreateDialog title="Добавить пункт" help="Пункт появится на витрине. Для приёма заявок добавьте рейс.">
    {close => <form noValidate className="grid gap-4" onSubmit={handleSubmit(async input => {
      const result = await api<Direction>("directions", input);
      if (result.ok) {
        saved(result.data.name);
        reset();
        close();
      } else {
        setError("root", { message: result.error.message });
        showErrors<keyof typeof input>(result.error, ["name", "district", "lat", "lng"],
          (key, message, shouldFocus) => setError(key, { message }, { shouldFocus }));
      }
    })}>
      <Field label="Населённый пункт" error={errors.name?.message}>
        <Input aria-invalid={!!errors.name} {...register("name")} />
      </Field>
      <Field label="Район или улус" error={errors.district?.message}>
        <Input aria-invalid={!!errors.district} {...register("district")} />
      </Field>
      <PointPicker lat={lat} lng={lng} onSelect={(lat, lng) => {
        setValue("lat", lat, { shouldValidate: true });
        setValue("lng", lng, { shouldValidate: true });
      }} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Широта" error={errors.lat?.message}>
          <Input placeholder="−90 … 90" aria-invalid={!!errors.lat} {...register("lat")} />
        </Field>
        <Field label="Долгота" error={errors.lng?.message}>
          <Input placeholder="−180 … 180" aria-invalid={!!errors.lng} {...register("lng")} />
        </Field>
      </div>
      <Alert message={errors.root?.message ?? (Object.keys(errors).length ? "Проверьте данные направления." : "")} />
      <Button type="submit" className="rounded-full" disabled={isSubmitting}>Сохранить</Button>
    </form>}
  </CreateDialog>;
}
