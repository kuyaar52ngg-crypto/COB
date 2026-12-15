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

  function close() {
    setOpen(false);
  }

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
      close();
      trigger.current?.focus();
    }
  }}>
    <div className="shop-width flex flex-wrap items-center justify-between gap-x-2 lg:flex-nowrap lg:gap-x-7">
      <Link href="/" prefetch={false} className="atlas-brand" onClick={close}
        aria-current={path === "/" ? "page" : undefined}>
        <Image className="atlas-mark" src="/icon.svg" alt="" width={36} height={36} unoptimized />
        <span className="atlas-wordmark">COB</span>
        <span className="atlas-caption">Доставка в северные улусы</span>
        <span className="sr-only">, на главную</span>
      </Link>
      <button type="button" ref={trigger} aria-controls="site-nav" aria-label="Меню" aria-expanded={open}
        className="grid size-11 shrink-0 place-items-center rounded-full border border-border hover:bg-secondary aria-expanded:bg-secondary lg:hidden"
        onClick={() => setOpen(!open)}>
        {open ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
      </button>
      <nav aria-label="Основная навигация" id="site-nav" className={(open ? "flex" : "hidden") +
        " w-full flex-col pb-4 text-[15px] font-semibold lg:flex lg:flex-1 lg:flex-row lg:items-center lg:gap-7 lg:pb-0"}>
        <div className="flex flex-col lg:flex-1 lg:flex-row lg:justify-center lg:gap-7 xl:gap-10">
          {links.map(([href, label]) => <Link key={href} href={href} prefetch={false} className="atlas-nav-link"
            aria-current={path === href ? "page" : undefined} onClick={close}
            onNavigate={href === "/track" && path === href ? event => {
              // Same-route navigation must drop a shared fragment and local selection.
              event.preventDefault();
              location.assign(href);
            } : undefined}>{label}</Link>)}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border pt-4 lg:mt-0 lg:border-0 lg:pt-0">
          <Link href={account} prefetch={false} aria-current={path === account ? "page" : undefined} onClick={close}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-input px-5 text-sm font-bold hover:border-primary hover:text-primary aria-[current=page]:border-primary aria-[current=page]:text-primary">
            <UserRound size={17} aria-hidden="true" />{accountLabel}
          </Link>
          {role && <button type="button" onClick={leave} className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <LogOut size={17} aria-hidden="true" />Выйти
          </button>}
        </div>
      </nav>
    </div>
    {error && <p role="alert" className="shop-width pb-4 text-destructive">Не удалось выйти. Проверьте подключение и повторите попытку.</p>}
  </header>;
}
