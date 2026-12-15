import { eq, sql } from "drizzle-orm";
import type { z } from "zod";
import type { directionSchema, flightSchema } from "@/components/dispatcher/validation";
import { directions, getDb, flights, type Transaction } from "@/db";
import type { Direction, Flight, Result } from "@/lib/contracts";
import { departureAt, weekStart } from "@/lib/format";

function invalid(field: string, message: string, code = "CONFLICT") {
  return { ok: false, error: { code, message, fields: { [field]: message } } } as const;
}

export async function createDirection(input: z.output<typeof directionSchema>): Promise<Result<Direction>> {
  const [data] = await getDb().insert(directions).values(input).onConflictDoNothing().returning();
  return data ? { ok: true, data } : invalid("name", "Пункт с таким названием уже есть в списке.");
}

export async function setVisibility(id: string, active: boolean): Promise<Result<Direction>> {
  const [data] = await getDb().update(directions).set({ active }).where(eq(directions.id, id)).returning();
  return data ? { ok: true, data } : { ok: false, error: { code: "NOT_FOUND", message: "Пункт не найден." } };
}

type FlightInput = z.output<typeof flightSchema>;

export async function insertFlight(
  tx: Transaction, { date, time, directionId }: FlightInput,
  draft?: { id: string; label: { name: string; district: string } },
): Promise<Result<Flight>> {
  const past = invalid("date", "Укажите будущую дату и время отправления.", "VALIDATION");
  if (date < "2000-01-01") return past;
  const instant = departureAt(date, time);
  const [direction] = await tx.select().from(directions).where(eq(directions.id, directionId)).for("update");
  if (!direction?.active) return invalid("directionId", "Выберите доступное направление.");
  if (draft && (direction.name !== draft.label.name || direction.district !== draft.label.district)) {
    return invalid("directionId", "Название направления изменилось. Обновите черновик.");
  }
  const [check] = await tx.select({ future: sql<boolean>`clock_timestamp() < ${instant.toISOString()}::timestamptz` })
    .from(directions).where(eq(directions.id, directionId));
  if (!check.future) return past;
  const [row] = await tx.insert(flights).values({
    ...(draft && { id: draft.id }),
    directionId, departureAt: instant, localDate: date, weekStart: weekStart(date),
  }).onConflictDoNothing().returning({
    id: flights.id, remainingG: flights.remainingG, remainingCm3: flights.remainingCm3,
  });
  if (!row) return invalid("date", "На этой неделе уже есть рейс по выбранному направлению.");
  return { ok: true, data: { ...row, directionId, departureAt: instant.toISOString() } };
}

export function createFlight(input: FlightInput) {
  return getDb().transaction(tx => insertFlight(tx, input));
}
