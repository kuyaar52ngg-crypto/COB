"use client";

import { cabinet } from "@/lib/roles";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { LogOut, Menu, UserRound, X } from "lucide-react";

const links = [["/products", "Продукты"], ["/schedule", "Расписание"], ["/track", "Отследить груз"]];

export function Header({ role }: { role?: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const account = cabinet(role);
  const accountLabel = role === "admin" ? "Админка" : role === "dispatcher" ? "Диспетчер" : role ? "Мои заявки" : "Войти";
  async function leave() {
    try {
      const { signOut } = await import("next-auth/react");
      await signOut({ redirect: false });
      window.location.replace("/login");
    } catch {
      setError(true);
    }
  }

  return <header className="border-b border-border" onKeyDown={event => {
    if (open && event.key === "Escape") {
      setOpen(false);
      trigger.current?.focus();
    }
  }}>
    <div className="shop-width flex min-h-16 flex-wrap items-center justify-between gap-x-10 lg:min-h-20">
      <Link href="/" prefetch={false} className="flex min-h-11 items-center gap-2 text-lg font-extrabold tracking-tight sm:text-xl"
        onClick={() => setOpen(false)}>
        <Image src="/icon.svg" alt="" width={36} height={36} unoptimized />Северный рейс
      </Link>
      <button type="button" ref={trigger} aria-controls="site-nav" aria-label="Меню" aria-expanded={open}
        className="grid size-11 place-items-center lg:hidden" onClick={() => setOpen(!open)}>
        {open ? <X /> : <Menu />}
      </button>
      <nav aria-label="Основная навигация" id="site-nav" className={(open ? "flex" : "hidden") +
        " site-nav w-full flex-col pb-3 text-[15px] font-semibold lg:flex lg:w-auto lg:flex-1 lg:flex-row lg:items-center lg:gap-8 lg:pb-0"}>
        {links.map(([href, label]) => <Link key={href} href={href} prefetch={false} aria-current={path === href ? "page" : undefined}
          onClick={() => setOpen(false)}>{label}</Link>)}
        <Link href={account} prefetch={false} aria-current={path === account ? "page" : undefined} onClick={() => setOpen(false)}
          className="text-primary lg:ml-auto"><UserRound size={19} />{accountLabel}</Link>
        {role && <button type="button" onClick={leave} className="text-muted-foreground"><LogOut size={18} />Выйти</button>}
      </nav>
    </div>
    {error && <p role="alert" className="shop-width text-destructive">Не удалось выйти. Проверьте подключение и повторите попытку.</p>}
  </header>;
}
