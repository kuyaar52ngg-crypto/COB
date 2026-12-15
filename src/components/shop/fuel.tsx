import { formatMoney, formatVolume, formatWeight } from "@/lib/format";
import type { Totals } from "@/lib/contracts";
import type { TariffSnapshot } from "@/lib/pricing";

type Props = {
  totals: Totals;
  tariff?: TariffSnapshot | null;
  id?: string;
};

function Rate({ title, amount, other }: { title: string; amount: number; other: number }) {
  const chosen = amount > other;
  const width = 100 * amount / Math.max(1, amount, other);
  return <div className="relative pb-2">
    <dt className="min-w-0 flex-1">
      <span className="block">{title}</span>
      <span aria-hidden className="absolute inset-x-0 bottom-0 block h-1 overflow-hidden rounded-full bg-border">
        <span className={"block h-full rounded-full " + (chosen ? "bg-primary" : "bg-input")} style={{ width: width + "%" }} />
      </span>
    </dt>
    <dd className={chosen ? "text-primary" : ""}>
      {formatMoney(amount)}
      {chosen && <span className="block text-xs font-bold">В расчёте</span>}
    </dd>
  </div>;
}

// И расчёт, и сохранённая заявка показывают полученные суммы, не перенося расчёт тарифа на клиент.
export function DeliveryCost({ totals, tariff, id }: Props) {
  const { byWeightKop, byVolumeKop, shippingKop } = totals;
  const tie = byWeightKop === byVolumeKop;
  const basis = byWeightKop > byVolumeKop ? "по весу" : "по объёму";
  return <>
    <dl className="grid gap-2 text-sm [&>div]:flex [&>div]:justify-between [&>div]:gap-3 [&_dd]:text-right [&_dd]:font-bold">
      <div><dt>Общий вес</dt><dd>{formatWeight(totals.weightG)}</dd></div>
      <div><dt>Объём</dt><dd>{formatVolume(totals.volumeCm3)}</dd></div>
      <div className="mt-2 border-t border-input/30 pt-4"><dt>Продукты</dt><dd>{formatMoney(totals.goodsKop)}</dd></div>
      <div><dt>{tie ? "Доставка · суммы равны" : "Доставка " + basis}</dt><dd>{formatMoney(shippingKop)}</dd></div>
      {tariff && <div className="text-muted-foreground">
        <dt>В том числе топливо</dt><dd>{formatMoney(tariff.fuelKop)}</dd>
      </div>}
    </dl>
    <details id={id} className="-my-2 text-sm">
      <summary className="min-h-11 cursor-pointer py-3 font-bold text-primary">Подробный расчёт</summary>
      <div className="mb-2 grid gap-4 rounded-2xl border border-border bg-white/65 p-3.5">
        <p>{tie ? "Суммы равны. За доставку платите один раз." : "Для всей заявки берём большую из двух сумм."}</p>
        <dl className="grid gap-4 [&>div]:flex [&>div]:justify-between [&>div]:gap-3 [&_dd]:text-right [&_dd]:font-bold">
          <Rate title={tariff ? "По весу с топливом" : "По весу, 100 ₽/кг"} amount={byWeightKop} other={byVolumeKop} />
          <Rate title={tariff ? "По объёму с топливом" : "По объёму, 25 000 ₽/м³"} amount={byVolumeKop} other={byWeightKop} />
        </dl>
        {tariff && <div className="grid gap-1.5 border-t border-border pt-3 text-muted-foreground">
          <p>Базовая доставка: {formatMoney(shippingKop - tariff.fuelKop)} (100 ₽/кг или 25 000 ₽/м³).</p>
          <p>Доля расходов на топливо уже включена в каждую ставку.</p>
          <p className="text-xs font-semibold">
            {tariff.distanceKm.toLocaleString("ru-RU")} км · {(tariff.consumptionCentiL / 100).toLocaleString("ru-RU")} л/100 км · {formatMoney(tariff.fuelPriceKop)}/л
          </p>
        </div>}
      </div>
    </details>
    <div className="flex justify-between gap-2 border-t border-input/30 pt-4 text-xl font-extrabold tracking-tight">
      <span>Итого</span><span>{formatMoney(totals.totalKop)}</span>
    </div>
  </>;
}
