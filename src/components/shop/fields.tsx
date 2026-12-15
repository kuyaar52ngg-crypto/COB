import { type ComponentProps } from "react";
import { CircleAlert } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function Field({ label, id, error, ...props }: ComponentProps<typeof Input> & {
  label: string; id: string; error?: string;
}) {
  return <div className="min-w-0">
    <Label htmlFor={id} className="mb-1.5 block">{label}</Label>
    <Input className="h-12 border-input bg-white/70 px-4" id={id} autoComplete="off" aria-invalid={!!error} aria-describedby={error ? id + "-error" : undefined} {...props} />
    {error && <p className="mt-1 text-sm text-destructive" id={id + "-error"}>{error}</p>}
  </div>;
}

export function Errors({ fields }: { fields: Record<string, { message?: string } | undefined> }) {
  const errors = Object.entries(fields).filter(([, e]) => e?.message);
  if (!errors.length) return null;
  return <div role="alert" className="rounded-xl bg-red-50 px-4 py-2 text-sm text-destructive">
    <p className="flex items-center gap-2 font-bold"><CircleAlert size={18} />Проверьте поля</p>
    {errors.map(([id, error]) => <button type="button" key={id} onClick={() => document.getElementById(id)?.focus()}
      className="block min-h-11 text-left underline underline-offset-2">{error?.message}</button>)}
  </div>;
}
