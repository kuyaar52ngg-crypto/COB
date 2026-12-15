import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Camera, PackagePlus, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { Cargo, CargoEstimate, Result } from "@/lib/contracts";
import { formatVolume } from "@/lib/format";
import { estimatedVolume, MAX_PHOTO_BYTES, PHOTO_TYPES } from "@/lib/order/cargo";
import { cargoEstimateSchema, customItemSchema } from "@/lib/order/validation";
import { Errors, Field } from "./fields";

type Props = {
  existing?: Cargo;
  save: (cargo: Cargo) => void;
  disabled: boolean;
};
type Fields = Omit<Cargo, "volumeM3" | "estimate">;
const fields = customItemSchema.omit({ volumeM3: true, estimate: true });

function CargoForm({ existing, save, disabled }: Props) {
  const form = useForm<Fields>({
    resolver: zodResolver(fields),
    defaultValues: {
      kind: "custom", quantity: existing?.quantity ?? 1,
      weightKg: existing?.weightKg ?? "", name: existing?.name ?? "",
    },
  });
  const { register, formState: { errors, isSubmitting } } = form;
  const weight = fields.shape.weightKg.safeParse(useWatch({ control: form.control, name: "weightKg" }));
  const [photo, setPhoto] = useState<File>();
  const [consent, setConsent] = useState(false);
  const [message, setMessage] = useState("");
  const [estimate, setEstimate] = useState<CargoEstimate | undefined>(existing?.estimate);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  function clearPhoto() {
    setPhoto(undefined);
    setConsent(false);
    setEstimate(undefined);
    setMessage("");
  }

  function select(file?: File) {
    if (!file) return;
    clearPhoto();
    if (file.size < 1 || file.size > MAX_PHOTO_BYTES || !PHOTO_TYPES.includes(file.type)) {
      return setMessage("Выберите JPEG, PNG или WebP не больше 3 МБ.");
    }
    setPhoto(file);
  }

  async function submit(data: Fields) {
    if (disabled || request.current) return;
    if (!photo) return save(estimate ? { ...data, estimate } : data);
    if (!consent) return setMessage("Подтвердите отправку фото или уберите его.");
    const controller = new AbortController();
    request.current = controller;
    setMessage("");
    try {
      const response = await fetch("/api/cargo/estimate", {
        method: "POST", cache: "no-store", body: photo,
        headers: { "Content-Type": photo.type, "X-Cargo-Weight-Kg": data.weightKg, "X-Cargo-Consent": "1" },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(22_000)]),
      });
      const result: Result<CargoEstimate> = await response.json();
      if (controller.signal.aborted) return;
      if (!result.ok) {
        setMessage(result.error.message);
      } else {
        setEstimate(cargoEstimateSchema.parse(result.data));
      }
    } catch {
      if (!controller.signal.aborted) setMessage("Оценка по фото недоступна. Можно продолжить по весу.");
    } finally {
      request.current = null;
      if (!controller.signal.aborted) {
        setPhoto(undefined);
        setConsent(false);
      }
    }
  }

  return <form noValidate onSubmit={event => { event.stopPropagation(); void form.handleSubmit(submit)(event); }}>
    <fieldset className="grid min-w-0 gap-4" disabled={disabled || isSubmitting}>
      <Errors fields={errors} />
      <Field label="Название груза" id="name" placeholder="Например, книги" {...register("name")} error={errors.name?.message} />
      <div className="grid items-start gap-3 min-[440px]:grid-cols-2">
        <Field label="Количество упаковок" id="quantity" inputMode="numeric" error={errors.quantity?.message}
          {...register("quantity", { setValueAs: value => /^\d+$/.test(String(value).trim()) ? Number(value) : NaN })} />
        <Field label="Вес, кг" id="weightKg" inputMode="decimal" placeholder="13" error={errors.weightKg?.message}
          {...register("weightKg", { onChange: () => { setEstimate(undefined); setMessage(""); } })} />
      </div>
      {photo ? <div className="grid min-w-0 gap-2 rounded-2xl border border-border bg-white/65 p-3 text-sm">
        <div className="flex min-w-0 items-center gap-2">
          <Camera size={18} aria-hidden />
          <span className="min-w-0 flex-1 truncate">{photo.name}</span>
          <Button size="sm" variant="ghost" onClick={clearPhoto}>Убрать фото</Button>
        </div>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary"
            checked={consent} onChange={event => setConsent(event.target.checked)} />
          Разрешаю отправить фото и вес внешнему ИИ для оценки объёма. На фото нет людей, документов и адресов.
        </label>
      </div> : <label className="flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-input bg-white/65 px-4 py-3 hover:bg-muted focus-within:ring-2 focus-within:ring-primary">
        <input className="sr-only" type="file" accept={PHOTO_TYPES.join(",")} aria-label="Фото груза"
          onChange={event => { select(event.target.files?.[0]); event.target.value = ""; }} />
        <Camera size={20} className="shrink-0 text-primary" aria-hidden />
        <span className="text-sm font-bold">Фото груза · необязательно
          <span className="block text-xs font-normal text-muted-foreground">Одна упаковка. JPEG, PNG или WebP до 3 МБ, 16 Мп.</span>
        </span>
      </label>}
      {message && <p role="alert" className="text-sm text-amber-800">{message}</p>}
      <div className="rounded-2xl bg-secondary p-4 text-sm text-secondary-foreground" role="status">
        {weight.success && <p className="font-bold">
          По {estimate ? "фото и весу" : "весу"} ≈ {formatVolume(estimatedVolume({ weightKg: weight.data, estimate }))} за упаковку
        </p>}
        <p>Это оценка, не обмер. Для нестандартного или объёмного груза уточните размеры у оператора перед отправкой.</p>
        {estimate && <Button size="sm" variant="link" className="px-0" onClick={clearPhoto}>Считать только по весу</Button>}
      </div>
      <Button type="submit" size="lg" className="rounded-full px-3" disabled={isSubmitting || (!!photo && !consent)}>
        {photo ? (isSubmitting ? "Оцениваем фото…" : "Оценить по фото") : existing ? "Сохранить" : "Добавить в заявку"}
      </Button>
    </fieldset>
  </form>;
}

export function CargoDialog({ existing, save, disabled }: Props) {
  const [open, setOpen] = useState(false);
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild>
      {existing ? <Button size="icon" variant="ghost" disabled={disabled} aria-label={"Изменить · " + existing.name}>
        <Pencil size={18} aria-hidden />
      </Button> : <Button id="add-cargo" variant="outline" size="sm" className="border-border px-3 min-h-12 sm:px-5" disabled={disabled}>
        <PackagePlus size={19} aria-hidden />Добавить свой груз
      </Button>}
    </DialogTrigger>
    <DialogContent className="grid-cols-1 rounded-[1.5rem] bg-background p-5 sm:p-7">
      <DialogTitle className="pr-7 text-2xl font-bold tracking-[-.04em] sm:text-3xl">{existing ? "Изменить груз" : "Добавить свой груз"}</DialogTitle>
      <DialogDescription className="text-sm text-muted-foreground">
        Укажите вес одной упаковки. Объём оценим по весу или по весу и фото. Вы платите только за доставку.
      </DialogDescription>
      <CargoForm existing={existing} disabled={disabled} save={item => { save(item); setOpen(false); }} />
    </DialogContent>
  </Dialog>;
}
