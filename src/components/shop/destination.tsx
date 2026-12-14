"use client";

import { useId, useRef, useState } from "react";
import { ArrowRight, Check, ChevronDown, MapPin, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { Direction } from "@/lib/contracts";
import { normalizeName } from "@/lib/format";
import { cn } from "@/lib/utils";

export type RouteProps = {
  directions: Direction[];
  selected?: Direction;
  onSelect: (id: string) => void;
  disabled?: boolean;
};

export function Destination({ directions, selected, onSelect, disabled }: RouteProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [index, setIndex] = useState(0);
  const listId = useId();
  const field = useRef<HTMLInputElement>(null);
  const query = normalizeName(search);
  const matches = directions.filter(d => normalizeName(d.name + " " + d.district).includes(query));

  function select(direction: Direction) {
    onSelect(direction.id);
    setOpen(false);
  }

  function changeSearch(value: string) {
    setSearch(value);
    setIndex(0);
    document.getElementById(listId)?.scrollTo(0, 0);
  }

  return (
    <Dialog open={open} onOpenChange={value => {
      changeSearch("");
      setOpen(value);
    }}>
      <DialogTrigger asChild>
        <button type="button" className="shop-route" disabled={disabled || !directions.length}>
          <MapPin size={23} className="text-primary" aria-hidden />
          <span><small>Откуда</small>Якутск</span>
          <ArrowRight size={19} className="text-muted-foreground" aria-hidden />
          <span className="min-w-0 wrap-anywhere">
            <small>Куда</small>{selected?.name ?? "Выбрать пункт"}
          </span>
          <ChevronDown size={19} aria-hidden />
        </button>
      </DialogTrigger>
      <DialogContent className="bg-white" onOpenAutoFocus={e => {
        e.preventDefault();
        field.current?.focus();
      }}>
        <div>
          <DialogTitle className="pr-8 text-xl font-extrabold">Куда отправить груз?</DialogTitle>
          <DialogDescription className="mt-1 text-sm text-muted-foreground">Отправление из Якутска</DialogDescription>
        </div>
        <div className="relative">
          <Search className="absolute top-3 left-3 text-muted-foreground" size={19} aria-hidden />
          <Input ref={field} role="combobox" aria-label="Пункт или район" placeholder="Пункт или район"
            autoComplete="off" className="px-10" aria-expanded aria-autocomplete="list" aria-controls={listId}
            aria-activedescendant={matches[index] ? listId + index : undefined} value={search}
            onChange={e => changeSearch(e.target.value)}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing || !matches.length) return;
              if (e.key === "Enter") {
                e.preventDefault();
                select(matches[index]);
              } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const next = (index + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length;
                setIndex(next);
                document.getElementById(listId + next)?.scrollIntoView({ block: "nearest" });
              }
            }} />
          {search && <Button variant="ghost" size="icon" className="absolute top-0 right-0"
            aria-label="Очистить поиск" onClick={() => { changeSearch(""); field.current?.focus(); }}>
            <X aria-hidden size={18} />
          </Button>}
        </div>
        <ul id={listId} role="listbox" aria-label="Пункты назначения" className="-mx-2 max-h-[50dvh] overflow-y-auto">
          {matches.map((direction, position) => (
            <li role="option" key={direction.id} id={listId + position} aria-selected={index === position}
              onMouseDown={e => e.preventDefault()} onClick={() => select(direction)}
              className={cn("flex cursor-pointer items-center justify-between gap-3 rounded-lg p-3 hover:bg-muted",
                index === position && "bg-secondary text-secondary-foreground")}>
              <span className="min-w-0 font-bold wrap-anywhere">{direction.name}
                <span className="block text-sm font-medium text-muted-foreground">{direction.district}</span>
              </span>
              {direction.id === selected?.id && <Check size={21} className="shrink-0 text-primary" aria-label="Текущее направление" />}
            </li>
          ))}
        </ul>
        {!matches.length && <p role="status" className="text-sm">Пункт не найден. Проверьте название или очистите поиск.</p>}
      </DialogContent>
    </Dialog>
  );
}
