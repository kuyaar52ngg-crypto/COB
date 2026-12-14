import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PackagePlus, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { Item } from "@/lib/contracts";
import { customItemSchema } from "@/lib/order";
import { Errors, Field } from "./fields";

type Cargo = Extract<Item, { kind: "custom" }>;

export function CargoDialog({ existing, save, disabled }: {
  existing?: Cargo; save: (cargo: Cargo) => void; disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const form = useForm<Cargo>({ resolver: zodResolver(customItemSchema) });
  const { register, formState: { errors } } = form;
  return <Dialog open={open} onOpenChange={show => {
    if (show) form.reset(existing ?? { kind: "custom", quantity: 1, weightKg: "", volumeM3: "", name: "" });
    setOpen(show);
  }}>
    <DialogTrigger asChild>
      {existing ? <Button size="icon" variant="ghost" disabled={disabled} aria-label={"Изменить · " + existing.name}>
        <Pencil size={18} aria-hidden />
      </Button> : <Button id="add-cargo" variant="outline" size="sm" className="border-border px-3 min-h-12 sm:px-5" disabled={disabled}>
        <PackagePlus size={19} aria-hidden />Добавить свой груз
      </Button>}
    </DialogTrigger>
    <DialogContent className="bg-white">
      <DialogTitle className="pr-8 text-xl font-extrabold">{existing ? "Изменить груз" : "Добавить свой груз"}</DialogTitle>
      <DialogDescription className="text-sm text-muted-foreground">Укажите вес и объём одной упаковки. В итог войдёт только доставка.</DialogDescription>
      <form noValidate className="grid gap-4" onSubmit={event => { event.stopPropagation(); void form.handleSubmit(data => { save(data); setOpen(false); })(event); }}>
        <Errors fields={errors} />
        <Field label="Название груза" id="name" placeholder="Например, книги" {...register("name")} error={errors.name?.message} />
        <Field label="Количество упаковок" id="quantity" inputMode="numeric" error={errors.quantity?.message}
          {...register("quantity", { setValueAs: value => /^\d+$/.test(String(value).trim()) ? Number(value) : NaN })} />
        <p className="-mt-2 text-xs text-muted-foreground">От 1 до 999 999 упаковок в строке, до 100 строк в заявке.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Вес, кг" id="weightKg" inputMode="decimal" placeholder="13" {...register("weightKg")} error={errors.weightKg?.message} />
          <Field label="Объём, м³" id="volumeM3" inputMode="decimal" placeholder="0,10" {...register("volumeM3")} error={errors.volumeM3?.message} />
        </div>
        <p className="-mt-2 text-xs text-muted-foreground">До 3 знаков после запятой для веса и до 6 для объёма.</p>
        <Button type="submit" size="lg">{existing ? "Сохранить" : "Добавить в заявку"}</Button>
      </form>
    </DialogContent>
  </Dialog>;
}
