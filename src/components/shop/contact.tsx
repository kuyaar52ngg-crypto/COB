import { useWatch } from "react-hook-form";
import { Info } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Field, Errors } from "./fields";
import type { useCheckout } from "./use-checkout";

const options = {
  phone: { label: "Телефон", type: "tel", placeholder: "+7 000 000-00-00" },
  email: { label: "Электронная почта", type: "email", placeholder: "name@example.org" },
  telegram: { label: "Telegram", type: "text", placeholder: "@username" },
};

export function Contact({ form, saving }: Pick<ReturnType<typeof useCheckout>, "form" | "saving">) {
  const { register, formState: { errors } } = form;
  const kind = useWatch({ control: form.control, name: "contactKind" });
  return <fieldset disabled={saving} className="grid min-w-0 gap-4 border-t border-border pt-6">
    <h2 className="text-2xl font-bold tracking-[-.035em] sm:text-3xl">Контакты</h2>
    <p className="flex items-start gap-2 text-sm text-muted-foreground">
      <Info size={18} className="shrink-0" aria-hidden />Укажите имя и контакт для связи по заявке.
    </p>
    <Errors fields={{ buyer: errors.name, contact: errors.contact }} />
    <Field label="Имя" id="buyer" error={errors.name?.message} {...register("name")} />
    <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
      <div>
        <Label htmlFor="kind" className="mb-1.5 block">Способ связи</Label>
        <select id="kind" className="h-12 w-full rounded-xl border border-input bg-white/70 px-3"
          {...register("contactKind", { onChange: () => { form.resetField("contact"); } })}>
          {Object.entries(options).map(([value, { label }]) => <option value={value} key={value}>{label}</option>)}
        </select>
      </div>
      <Field id="contact" {...options[kind]} error={errors.contact?.message} {...register("contact")} />
    </div>
  </fieldset>;
}
