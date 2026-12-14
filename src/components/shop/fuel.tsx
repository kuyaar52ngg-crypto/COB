import { formatMoney } from "@/lib/format";
import type { TariffSnapshot } from "@/lib/pricing";

export function FuelRows({ tariff, shippingKop }: { tariff: TariffSnapshot; shippingKop: number }) {
  const { distanceKm, consumptionCentiL, fuelPriceKop, fuelKop } = tariff;
  return <>
    <div><dt>Базовая доставка</dt><dd>{formatMoney(shippingKop - fuelKop)}</dd></div>
    <div>
      <dt>Доля расходов на топливо
        <span className="mt-1 block text-xs text-muted-foreground">
          {distanceKm.toLocaleString("ru-RU")} км · {(consumptionCentiL / 100).toLocaleString("ru-RU")} л/100 км · {formatMoney(fuelPriceKop)}/л
        </span>
      </dt>
      <dd>{formatMoney(fuelKop)}</dd>
    </div>
  </>;
}
