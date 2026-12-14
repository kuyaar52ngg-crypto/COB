import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { directions, flights, getDb, orders, statusEvents } from "@/db";

test("БД ограничивает рейс, повтор отправки и изменение истории", async () => {
  const db = getDb();
  const [{ id: directionId }] = await db.insert(directions).values({
    name: "Учебное направление", district: "Тестовый район", lat: 65, lng: 129,
  }).returning();
  const sunday = {
    directionId, departureAt: new Date("2027-01-03T14:59:00Z"),
    localDate: "2027-01-03", weekStart: "2026-12-28",
  };
  const monday = {
    directionId, departureAt: new Date("2027-01-03T15:00:00Z"),
    localDate: "2027-01-04", weekStart: "2027-01-04",
  };
  const [flight] = await db.insert(flights).values([sunday, monday]).returning();
  for (const outOfRange of [
    { remainingG: -1 }, { remainingG: 4_000_001 },
    { remainingCm3: -1 }, { remainingCm3: 16_000_001 },
  ]) {
    await expect(db.update(flights).set(outOfRange).where(eq(flights.id, flight.id)))
      .rejects.toMatchObject({ cause: { code: "23514" } });
  }
  const sameWeek = {
    ...monday, departureAt: new Date("2027-01-09T16:00:00Z"), localDate: "2027-01-10",
  };
  await expect(db.insert(flights).values(monday)).rejects.toMatchObject({ cause: { code: "23505" } });
  await expect(db.insert(flights).values(sameWeek)).rejects.toMatchObject({ cause: { code: "23505" } });
  await expect(db.insert(flights).values({ ...sameWeek, weekStart: "2027-01-11" }))
    .rejects.toMatchObject({ cause: { code: "23514" } });
  const order = {
    key: "example", fingerprint: "test", flightId: flight.id,
    name: "Тест", contactKind: "email" as const, contact: "test@example.invalid",
    weightG: 1000, volumeCm3: 1000, goodsKop: 0, byWeightKop: 10000, byVolumeKop: 2500,
    shippingKop: 10000, totalKop: 10000,
  };
  const [{ id: orderId }] = await db.insert(orders).values({ ...order, number: "T1" }).returning();
  await expect(db.insert(orders).values({ ...order, number: "T2" }))
    .rejects.toMatchObject({ cause: { code: "23505" } });
  const event = { orderId, status: "confirmed" as const };
  await db.insert(statusEvents).values(event);
  await expect(db.insert(statusEvents).values(event)).rejects.toMatchObject({ cause: { code: "23505" } });
  await expect(db.delete(statusEvents).where(eq(statusEvents.orderId, orderId)))
    .rejects.toMatchObject({ cause: { code: "23514" } });
});
