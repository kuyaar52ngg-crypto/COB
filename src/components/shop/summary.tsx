import { CalendarDays, CircleAlert, LoaderCircle } from "lucide-react";
import { FuelRows } from "./fuel";
import { Button } from "@/components/ui/button";
import type { Quote, Issue } from "@/lib/contracts";
import { formatMoney, formatDateTime, formatWeight, formatVolume } from "@/lib/format";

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
  return <div className="text-sm text-[#b45309]">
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
      <p className="flex items-center gap-2 text-sm font-semibold text-muted-foreground"><CalendarDays size={17} />Дата отправления</p>
      <p className="mt-1 text-lg font-extrabold">{formatDateTime(flight.departureAt)} <span className="text-sm font-medium">по Якутску</span></p>
    </div>}
    <Shortage {...quote} />
    <dl className="grid gap-2">
      <div><dt>Общий вес</dt><dd>{formatWeight(totals.weightG)}</dd></div>
      <div><dt>Объём</dt><dd>{formatVolume(totals.volumeCm3)}</dd></div>
      <div><dt>Продукты</dt><dd>{formatMoney(totals.goodsKop)}</dd></div>
      <div><dt>Доставка</dt><dd>{formatMoney(totals.shippingKop)}</dd></div>
      {quote.tariff && <div className="text-sm text-muted-foreground">
        <dt>В том числе топливо</dt><dd>{formatMoney(quote.tariff.fuelKop)}</dd>
      </div>}
    </dl>
    <details id="tariff-details" className="-my-3 text-sm">
      <summary className="min-h-11 cursor-pointer py-3 font-bold text-primary">Подробный расчёт</summary>
      <dl className="mb-2 grid gap-1">
        <div><dt>{quote.tariff ? "По весу с топливом" : "По весу, 100 ₽/кг"}</dt><dd>{formatMoney(totals.byWeightKop)}</dd></div>
        <div><dt>{quote.tariff ? "По объёму с топливом" : "По объёму, 25 000 ₽/м³"}</dt><dd>{formatMoney(totals.byVolumeKop)}</dd></div>
        {quote.tariff && <FuelRows tariff={quote.tariff} shippingKop={totals.shippingKop} />}
      </dl>
      <p className="pb-3">Для всей заявки берём большую сумму. При равенстве учитываем её один раз.
        {quote.tariff && " К базовой цене (100 ₽/кг или 25 000 ₽/м³) прибавляем долю топлива по весу или объёму, в зависимости от того, что занимает больше места на рейсе."}
      </p>
    </details>
    <div className="flex justify-between gap-2 border-t border-border pt-4 text-xl font-extrabold"><span>Итого</span><span>{formatMoney(totals.totalKop)}</span></div>
    {reason && <p className="text-sm font-bold text-[#b45309]">{reasons[reason]}</p>}
  </div>;
}
