import type { ReactNode } from "react";
import { CalendarDays, CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { Flight } from "@/lib/contracts";
import { formatDateTime, YAKUTSK } from "@/lib/format";
import { Destination, type RouteProps } from "./destination";
import { FlightLoad } from "./flight-load";

const day = new Intl.DateTimeFormat("ru-RU", {
  timeZone: YAKUTSK, day: "numeric", month: "long", hour: "2-digit", minute: "2-digit",
});

export function Route({ flights, children, ...props }: RouteProps & { flights: Flight[]; children: ReactNode }) {
  const list = flights.filter(f => f.directionId === props.selected?.id).slice(0, 2);
  return <>
    <Destination {...props} />
    <div aria-live="polite" aria-atomic="true" className="mt-4 text-sm text-muted-foreground sm:mt-5">
      {!props.directions.length ? (
        <div className="flex flex-wrap items-center gap-x-4">
          <p>Пока нет доступных направлений.</p>
          <Button onClick={() => window.location.reload()} variant="link" className="px-0">Повторить</Button>
        </div>
      ) : !props.selected ? <p role="alert">Выберите доступное направление.</p> : list.length ? (
        <>
          <div className="flex items-center gap-2">
            <CalendarDays size={16} strokeWidth={1.75} aria-hidden />
            {list.length === 1 ? "Ближайший рейс" : "Ближайшие рейсы"} · время по Якутску
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-[15px] font-semibold text-foreground">
            {list.map(f => <time key={f.id} dateTime={f.departureAt}>{day.format(new Date(f.departureAt))}</time>)}
          </div>
          <FlightLoad flight={list[0]} title={list.length > 1 ? "Загрузка ближайшего рейса" : "Загрузка машины"} />
        </>
      ) : <p>Пока нет запланированных рейсов</p>}
    </div>
    {children}
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="link" className="mt-2 px-0 font-semibold text-muted-foreground hover:text-primary"><CircleHelp size={17} aria-hidden />Как считается доставка</Button>
      </DialogTrigger>
      <DialogContent className="rounded-[1.5rem] bg-background leading-relaxed">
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
