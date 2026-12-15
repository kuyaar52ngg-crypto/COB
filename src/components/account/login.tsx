"use client";

import { cabinet } from "@/lib/roles";
import { useState } from "react";
import { getSession, signIn } from "next-auth/react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { loginSchema } from "@/components/dispatcher/validation";
import { registrationSchema } from "./validation";
import { Field, retry, submitForm } from "./form";

export function Login({ target, configured, expired }: { target: string; configured: boolean; expired: boolean }) {
  const [signup, setSignup] = useState(false);
  const schema = signup ? registrationSchema : loginSchema;
  const { register, handleSubmit, reset, setError, formState: { errors, isSubmitting, isReady } } = useForm({
    resolver: zodResolver(schema), shouldUnregister: true,
  });
  const submit = handleSubmit(async input => {
    const login = "email" in input ? input.email : input.login;
    let created = false;
    try {
      if ("email" in input) {
        const message = await submitForm("/api/register", input);
        if (message) return setError("email", { message }, { shouldFocus: true });
        created = true;
      }
      const result = await signIn("credentials", { login, password: input.password, redirect: false, redirectTo: target });
      if (result?.ok && !result.error) {
        const session = await getSession();
        if (session) {
          window.location.replace(cabinet(session.user.role, target));
          return;
        }
      }
      if (created) {
        setSignup(false);
        reset({ login, password: "" });
      }
      const message = result?.code === "rate_limit" ? "Много попыток. Повторите через 5 минут."
        : result?.code === "credentials" ? "Проверьте почту или логин и пароль." : retry;
      setError("password", { message }, { shouldFocus: true });
    } catch {
      if (created) {
        setSignup(false);
        reset({ login, password: "" });
      }
      setError("root", { message: created ? "Аккаунт создан. Войдите ещё раз." : retry });
    }
  });
  return <main className="mx-auto w-full max-w-[470px] px-5 py-12 sm:py-[clamp(5rem,12vh,9rem)]">
    <h1 className="mb-8 text-center text-[clamp(2.25rem,6vw,3.25rem)] leading-[1.06] font-bold tracking-[-.05em] text-balance">{signup ? "Создать аккаунт" : "Вход в кабинет"}</h1>
    {target === "/" && <p className="mb-6 text-center text-sm text-muted-foreground">
      После входа вы вернётесь к оформлению. Заявку нужно будет подтвердить.
    </p>}
    <form method="post" noValidate onSubmit={submit}>
      <fieldset className="grid min-w-0 gap-5" disabled={!isReady}>
        {expired && <p role="status" className="rounded-xl bg-secondary p-3 text-sm">Сеанс завершён. Войдите заново.</p>}
        {!configured && <p role="alert" className="font-semibold text-destructive">Вход временно недоступен.</p>}
        {signup ? <>
          <Field label="Имя" autoComplete="name" {...register("name")} error={"name" in errors ? errors.name?.message : undefined} />
          <Field label="Электронная почта" type="email" autoComplete="email" {...register("email")}
            error={"email" in errors ? errors.email?.message : undefined} />
        </> : <Field label="Почта или логин" autoComplete="username" {...register("login")}
          error={"login" in errors ? errors.login?.message : undefined} />}
        <Field label="Пароль" type="password" autoComplete={signup ? "new-password" : "current-password"}
          placeholder={signup ? "Минимум 8 символов" : undefined} {...register("password")} error={errors.password?.message} />
        {errors.root && <p className="text-destructive" role="alert">{errors.root.message}</p>}
        <Button type="submit" className="mt-1 min-h-13 rounded-full text-base" disabled={!configured || isSubmitting}>
          {isSubmitting ? "Подождите…" : signup ? "Зарегистрироваться" : "Войти"}
        </Button>
      </fieldset>
    </form>
    <Button className="mt-3 w-full rounded-full" variant="link" disabled={!isReady || isSubmitting}
      onClick={() => { reset(); setSignup(!signup); }}>{signup ? "Войти" : "Регистрация"}</Button>
  </main>;
}
