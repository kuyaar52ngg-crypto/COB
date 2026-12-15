import type { Flight } from "@/lib/contracts";
import { CAPACITY_CM3, CAPACITY_G, formatDateTime, formatVolume, formatWeight } from "@/lib/format";

const percent = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });

function occupied(value: number) {
  // Небольшой остаток места не должен выглядеть как полностью занятая машина.
  if (value > 99.9 && value < 100) return ">99,9 %";
  if (value > 0 && value < 0.1) return "<0,1 %";
  return percent.format(value) + " %";
}

function Meter({ label, free, capacity, format }: {
  label: string; free: number; capacity: number; format: (n: number) => string;
}) {
  const used = 100 * (capacity - free) / capacity;
  const filled = occupied(used);
  const left = format(free);
  return <div className="grid min-w-0 content-start gap-1 text-xs">
    <div className="flex flex-wrap justify-between gap-x-1 text-foreground">
      <span>{label}</span>
      <span className="font-bold">{filled}</span>
    </div>
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={used} aria-valuetext={`Занято ${filled}, свободно ${left}`}
      className="h-1.5 overflow-hidden rounded-full bg-border">
      <div className="h-full rounded-full bg-primary motion-safe:transition-[width]" style={{ width: used + "%" }} />
    </div>
    <p className="text-muted-foreground">Свободно {left}</p>
  </div>;
}

export function FlightLoad({ flight, title }: { flight: Flight; title?: string }) {
  const { remainingG, remainingCm3 } = flight;
  if (!Number.isSafeInteger(remainingG) || remainingG < 0 || remainingG > CAPACITY_G
    || !Number.isSafeInteger(remainingCm3) || remainingCm3 < 0 || remainingCm3 > CAPACITY_CM3) {
    return <p className="mt-2 text-xs text-muted-foreground">Загрузка машины пока неизвестна</p>;
  }
  const full = remainingG === 0 || remainingCm3 === 0;
  return <div role="group" aria-label={"Загрузка машины · " + formatDateTime(flight.departureAt)}
    className={title ? "mt-3" : "mt-2"}>
    {(title || full) && <p className="mb-1.5 flex flex-wrap justify-between gap-x-2 text-sm font-semibold text-foreground">
      {title && <span>{title}</span>}
      {full && <strong>Мест нет</strong>}
    </p>}
    <div className="grid grid-cols-2 gap-x-4">
      <Meter label="Вес" free={remainingG} capacity={CAPACITY_G} format={formatWeight} />
      <Meter label="Объём" free={remainingCm3} capacity={CAPACITY_CM3} format={formatVolume} />
    </div>
  </div>;
}
