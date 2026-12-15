import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Alert, Field } from "@/components/dispatcher/shared";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { Result } from "@/lib/contracts";
import type { CatalogItem } from "@/server/admin/catalog";
import { productForm, units } from "./product-schema";

type Props = { item?: CatalogItem; saving: (value: boolean) => void; saved: (name: string) => void };

export function ProductEditor({ item, saved, saving }: Props) {
  const [newId] = useState(() => item ? undefined : crypto.randomUUID());
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(productForm, undefined, { raw: true }),
    defaultValues: {
      name: item?.name ?? "", unit: item?.unit as typeof units[number] ?? "упаковка",
      insideUnit: item?.insideUnit as typeof units[number] ?? "пачка", inside: String(item?.inside ?? 1),
      weight: item ? String(item.weightG / 1000) : "", volume: item ? String(item.volumeCm3 / 1000000) : "",
      price: item ? String(item.priceKop / 100) : "", available: item?.available ?? false,
    },
  });
  const submit = handleSubmit(async input => {
    saving(true);
    try {
      const revision = item ? { id: item.id, version: item.version } : { id: newId };
      const response = await fetch("/api/admin/products", {
        method: item ? "PATCH" : "POST", cache: "no-store", signal: AbortSignal.timeout(20_000),
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...input, ...revision }),
      });
      const result: Result<CatalogItem> = await response.json();
      if (result.ok) saved(result.data.name);
      else setError("root", { type: result.error.code, message: result.error.message });
    } catch {
      setError("root", { message: "Ответ не получен. Обновите страницу и проверьте каталог." });
    } finally {
      saving(false);
    }
  });
  return <form noValidate onSubmit={submit}>
    <fieldset className="grid min-w-0 gap-4" disabled={isSubmitting}>
      <Field label="Название товара" error={errors.name?.message}>
        <Input {...register("name")} aria-invalid={!!errors.name} />
      </Field>
      <div className="grid gap-3 min-[360px]:grid-cols-2">
        <Field label="Цена, ₽" error={errors.price?.message}>
          <Input inputMode="decimal" {...register("price")} aria-invalid={!!errors.price} />
        </Field>
        <Field label="Единица продажи" error={errors.unit?.message}>
          <select className="h-11 min-w-0 rounded-xl border border-input bg-white/70 px-2 text-base font-medium" {...register("unit")}>
            {units.map(unit => <option key={unit}>{unit}</option>)}
          </select>
        </Field>
        <Field label="Масса, кг" error={errors.weight?.message}>
          <Input inputMode="decimal" {...register("weight")} aria-invalid={!!errors.weight} />
        </Field>
        <Field label="Объём, м³" error={errors.volume?.message}>
          <Input inputMode="decimal" {...register("volume")} aria-invalid={!!errors.volume} />
        </Field>
        <Field label="Кол-во внутри" error={errors.inside?.message}>
          <Input inputMode="numeric" {...register("inside")} aria-invalid={!!errors.inside} />
        </Field>
        <Field label="Что внутри" error={errors.insideUnit?.message}>
          <select className="h-11 min-w-0 rounded-xl border border-input bg-white/70 px-2 text-base font-medium" {...register("insideUnit")}>
            {units.map(unit => <option key={unit}>{unit}</option>)}
          </select>
        </Field>
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-muted px-3 py-2 text-sm font-bold">
        <input className="size-5 shrink-0 accent-primary" type="checkbox" {...register("available")} />
        Показывать на витрине
      </label>
      <Alert message={errors.root?.message ?? (Object.keys(errors).length ? "Проверьте поля товара." : "")} />
      {errors.root && <a href="/admin" className="text-sm font-bold text-primary underline">Обновить страницу</a>}
      <Button type="submit" className="rounded-full">{isSubmitting ? "Сохраняем…" : "Сохранить"}</Button>
    </fieldset>
  </form>;
}
