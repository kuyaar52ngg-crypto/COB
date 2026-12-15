import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import type { Result } from "@/lib/contracts";

export function Field({ label, error, ...props }: ComponentProps<"input"> & { label: string; error?: string }) {
  const id = "account-" + props.name;
  return <div className="grid gap-2 text-sm">
    <label className="font-semibold" htmlFor={id}>{label}</label>
    <Input {...props} id={id} className="h-12 border-input bg-white/80 px-4" aria-invalid={!!error} aria-describedby={error ? id + "-error" : undefined} />
    {error && <p className="text-destructive" role="alert" id={id + "-error"}>{error}</p>}
  </div>;
}

export async function submitForm(url: string, data: object, method = "POST") {
  const response = await fetch(url, {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
    signal: AbortSignal.timeout(15_000),
  });
  const result: Result<null> = await response.json();
  if (response.status === 401) window.location.replace("/login?next=/account&expired=1");
  return result.ok ? null : result.error.message;
}

export const retry = "Не удалось связаться с сервером. Повторите попытку.";
