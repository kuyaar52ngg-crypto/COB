import type { ReactNode } from "react";
import { CalendarDays, CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { Flight } from "@/lib/contracts";
import { formatDateTime, YAKUTSK } from "@/lib/format";
import { Destination, type RouteProps } from "./destination";

const day = new Intl.DateTimeFormat("ru-RU", { timeZone: YAKUTSK, day: "numeric", month: "long" });

export function Route({ flights, children, ...props }: RouteProps & { flights: Flight[]; children: ReactNode }) {
  const list = flights.filter(f => f.directionId === props.selected?.id).slice(0, 2);
  return <>
    <Destination {...props} />
    {!props.directions.length ? (
      <div><p>Пока нет доступных направлений.</p><Button onClick={() => window.location.reload()} variant="link">Повторить</Button></div>
    ) : !props.selected ? <p role="alert">Выберите доступное направление.</p> :
    <div aria-live="polite" className="mt-4 flex items-center gap-2 text-sm font-semibold text-muted-foreground">
      <CalendarDays size={18} aria-hidden className="shrink-0 text-primary" />
      {list.length ? "Ближайшие рейсы · " + list.map(f => day.format(new Date(f.departureAt))).join(" и ") : "Пока нет запланированных рейсов"}
    </div>}
    {children}
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="link" className="px-0"><CircleHelp size={18} aria-hidden />Как считается доставка</Button>
      </DialogTrigger>
      <DialogContent className="bg-white">
        <DialogTitle className="pr-9 text-xl font-extrabold">Как считается доставка</DialogTitle>
        <DialogDescription className="font-bold wrap-anywhere">Якутск → {props.selected?.name ?? "Пункт назначения"}</DialogDescription>
        {list.length > 0 && <div>
          <h3 className="mb-1 text-sm text-muted-foreground">Дата отправления по Якутску</h3>
          {list.map(f => <p key={f.id}>{formatDateTime(f.departureAt)}</p>)}
        </div>}
        <p>Сравниваем базовую доставку всей заявки по весу (100 ₽ за кг) и по объёму (25 000 ₽ за м³). Берём большую сумму.</p>
        <p>Для маршрутов с доплатой учитываем расстояние, расход и цену топлива. Оплачиваете только свою долю рейса. Сумма видна в подробном расчёте.</p>
        <p>Отправим всё вместе ближайшим рейсом, в котором есть место. Один рейс вмещает до 4 000 кг и 16 м³.</p>
      </DialogContent>
    </Dialog>
  </>;
}
