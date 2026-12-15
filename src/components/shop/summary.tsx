import { CalendarDays, CircleAlert, LoaderCircle } from "lucide-react";
import { DeliveryCost } from "./fuel";
import { FlightLoad } from "./flight-load";
import { Button } from "@/components/ui/button";
import type { Quote, Issue } from "@/lib/contracts";
import { formatDateTime, formatWeight, formatVolume } from "@/lib/format";

const reasons = {
  NO_SPACE: "На запланированных рейсах недостаточно места. Измените состав или направление.",
  NO_FLIGHTS: "На этом направлении пока нет рейсов. Выберите другой пункт.",
  TOO_LARGE: "Груз превышает вместимость целого рейса (4 000 кг или 16 м³). Уменьшите количество.",
};

function Shortage({ skipped, totals }: Quote) {
  if (!skipped) return null;
  const missing = [];
  if (totals.weightG > skipped.remainingG) missing.push("по весу свободно " + formatWeight(skipped.remainingG)
    + ", нужно " + formatWeight(totals.weightG) + ", не хватает " + formatWeight(totals.weightG - skipped.remainingG));
  if (totals.volumeCm3 > skipped.remainingCm3) missing.push("по объёму свободно " + formatVolume(skipped.remainingCm3)
    + ", нужно " + formatVolume(totals.volumeCm3) + ", не хватает " + formatVolume(totals.volumeCm3 - skipped.remainingCm3));
  return <div className="grid gap-1 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
    <p className="flex items-center gap-2 font-bold"><CircleAlert size={17} />Ближайший рейс не подходит</p>
    <p>{formatDateTime(skipped.departureAt)} по Якутску</p>
    {missing.map(reason => <p key={reason}>{reason.charAt(0).toUpperCase() + reason.slice(1)}.</p>)}
  </div>;
}

export function Summary({ quote, issue, retry }: { quote?: Quote; issue?: Issue; retry: () => void }) {
  if (issue) return <div role="alert" className="py-2">
    <p className="text-destructive">{issue.message}</p>
    <Button className="px-0" variant="link" onClick={retry}>Повторить</Button>
  </div>;
  if (!quote) return <p role="status" className="flex items-center gap-2"><LoaderCircle size={18} className="motion-safe:animate-spin" />Рассчитываем доставку…</p>;
  const { totals, flight, reason } = quote;
  return <div className="grid gap-4 wrap-anywhere" aria-live="polite">
    {flight && <div>
      <p className="flex items-center gap-2 text-sm font-semibold text-muted-foreground"><CalendarDays size={17} />Дата отправления заявки</p>
      <time dateTime={flight.departureAt} className="mt-1 block text-lg font-bold tracking-tight">{formatDateTime(flight.departureAt)} <span className="inline-block text-sm font-medium">по Якутску</span></time>
      <FlightLoad flight={flight} title="Загрузка до бронирования" />
    </div>}
    <Shortage {...quote} />
    <DeliveryCost id="tariff-details" totals={totals} tariff={quote.tariff} />
    {reason && <p className="rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-950">{reasons[reason]}</p>}
  </div>;
}
