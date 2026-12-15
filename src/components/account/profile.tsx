"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Field, retry, submitForm } from "./form";
import { profileSchema } from "./validation";

export function Profile({ name, email }: { name: string; email: string }) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const { control, register, handleSubmit, reset, setError, formState: { errors, isSubmitting, isDirty } } =
    useForm({ resolver: zodResolver(profileSchema), defaultValues: { name, email }, shouldUnregister: true });
  const changingEmail = useWatch({ control, name: "email" })?.trim().toLowerCase() !== email;
  const submit = handleSubmit(async input => {
    try {
      const message = await submitForm("/api/account", input, "PATCH");
      if (message) return setError("root", { message });
      reset({ name: input.name, email: input.email });
      setSaved(true);
      router.refresh();
    } catch {
      setError("root", { message: retry });
    }
  });
  return <form method="post" className="grid min-w-0 gap-4 rounded-[1.5rem] border border-border bg-white/50 p-5 sm:p-6 lg:sticky lg:top-5" noValidate onChange={() => setSaved(false)} onSubmit={submit}>
    <h2 className="text-2xl font-bold tracking-[-.035em]">Профиль</h2>
    <Field label="Имя" autoComplete="name" {...register("name")} error={errors.name?.message} />
    <Field label="Электронная почта" type="email" autoComplete="email" {...register("email")} error={errors.email?.message} />
    {changingEmail && <Field label="Текущий пароль" type="password" autoComplete="current-password"
      {...register("password")} error={errors.password?.message} />}
    {errors.root && <p role="alert" className="text-sm text-destructive">{errors.root.message}</p>}
    <Button variant="outline" type="submit" className="mt-2 rounded-full border-primary text-primary" disabled={saved || !isDirty || isSubmitting}>Сохранить</Button>
    {saved && <p role="status" className="text-sm">Профиль обновлён</p>}
  </form>;
}
