import type { Flight, Quote, Totals } from "@/lib/contracts";
import { CAPACITY_CM3, CAPACITY_G } from "@/lib/format";

type Selection = Pick<Quote, "flight" | "reason" | "skipped">;

// Сервер передаёт открытые рейсы одного направления, отобранные по часам PostgreSQL.
export function pickFlight({ weightG, volumeCm3 }: Totals, flights: readonly Flight[]): Selection {
  if (weightG > CAPACITY_G || volumeCm3 > CAPACITY_CM3) {
    return { flight: null, reason: "TOO_LARGE", skipped: null };
  }
  if (!flights.length) return { flight: null, reason: "NO_FLIGHTS", skipped: null };
  const schedule = [...flights].sort((a, b) => Date.parse(a.departureAt) - Date.parse(b.departureAt));
  const flight = schedule.find(f => f.remainingG >= weightG && f.remainingCm3 >= volumeCm3) ?? null;
  return { flight, reason: flight ? null : "NO_SPACE", skipped: flight === schedule[0] ? null : schedule[0] };
}
