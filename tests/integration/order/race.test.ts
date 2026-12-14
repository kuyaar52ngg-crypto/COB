import "../cargo/cookie";
import { issueEstimate } from "@/server/cargo/proof";
import { ownerId } from "./session";
import { expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { directions, flights, getDb, orders } from "@/db";
import { addDays, departureAt, weekStart, yakutskDate } from "@/lib/format";
import { confirmOrder, quoteCart } from "@/server/orders";
import { POST } from "@/app/api/orders/route";
import { cart, customer, request } from "./fixture";

test.each([false, true])("Б. Два соединения за последнее место, третий рейс %s", async withThird => {
  const db = getDb();
  const [{ id: directionId }] = await db.insert(directions).values({
    name: withThird ? "Три рейса" : "Два рейса", lat: 70, lng: 130, district: "Район",
  }).returning();
  const schedule = await db.insert(flights).values((withThird ? [1, 8, 15] : [1, 8]).map(days => {
    const localDate = addDays(yakutskDate(new Date()), days);
    return { directionId, localDate, departureAt: departureAt(localDate, "10:00"), weekStart: weekStart(localDate) };
  })).returning();

  for (const volumeCm3 of [15_850_000, 15_700_000]) {
    const estimate = await issueEstimate("3900", volumeCm3);
    const cargo = {
      directionId,
      items: [{ kind: "custom" as const, name: "Загрузка", quantity: 1, weightKg: "3900", estimate }],
    };
    await confirmOrder(customer((await quoteCart(cargo)).offer!, cargo), ownerId);
  }
  const source = { ...cart, directionId };
  const pair = await Promise.all([quoteCart(source), quoteCart(source)]);
  for (const q of pair) {
    expect(q.flight).toMatchObject({ id: schedule[1].id, remainingG: 100000, remainingCm3: 300000 });
  }

  // Держим строку до тех пор, пока оба независимых серверных запроса не ждут блокировки.
  const blocker = await db.$client.connect();
  let results: Promise<Response[]>;
  try {
    await blocker.query("BEGIN");
    await blocker.query("SELECT id FROM flights WHERE id=$1 FOR UPDATE", [schedule[1].id]);
    results = Promise.all(pair.map(q => POST(request("orders", customer(q.offer!, source)))));
    await expect.poll(async () => {
      const waits = await blocker.query("SELECT pid FROM pg_stat_activity WHERE wait_event_type='Lock'");
      await blocker.query("SELECT pg_stat_clear_snapshot()");
      return waits.rowCount;
    }).toBe(2);
  } finally {
    await blocker.query("ROLLBACK");
    blocker.release();
  }
  const responses = await results;
  expect(responses.map(r => r.status).sort()).toEqual([201, 409]);
  const loser = await responses.find(r => r.status === 409)!.json();
  expect(loser).toMatchObject({
    ok: false, error: withThird
      ? { code: "OFFER_CHANGED", quote: { flight: { id: schedule[2].id }, offer: expect.any(String) } }
      : { code: "NO_SPACE", quote: { flight: null, offer: null, reason: "NO_SPACE" } },
  });
  const after = await db.select().from(flights)
    .where(eq(flights.directionId, directionId)).orderBy(flights.departureAt);
  expect(after[0]).toMatchObject({ remainingG: 100000, remainingCm3: 150000 });
  expect(after[1]).toMatchObject({ remainingG: 60000, remainingCm3: 100000 });
  expect(await db.$count(orders, eq(orders.flightId, schedule[1].id))).toBe(2);
  if (withThird) {
    expect(after[2]).toMatchObject({ remainingG: 4000000, remainingCm3: 16000000 });
    expect(await db.$count(orders, eq(orders.flightId, schedule[2].id))).toBe(0);
  }
});

test("время отправления проверяется после ожидания, истёкший рейс не получает заказ", async () => {
  const db = getDb();
  const [{ id: directionId }] = await db.insert(directions).values({
    name: "Уходящий рейс", lat: 70, lng: 130, district: "Район",
  }).returning();
  const deadline = new Date(Date.now() + 1500);
  const localDate = yakutskDate(deadline);
  const [flight] = await db.insert(flights).values({
    directionId, localDate, departureAt: deadline, weekStart: weekStart(localDate),
  }).returning();
  const source = { ...cart, directionId };
  const quote = await quoteCart(source);
  expect(quote.flight?.id).toBe(flight.id);
  const blocker = await db.$client.connect();
  let pending: Promise<Response>;
  try {
    await blocker.query("BEGIN");
    await blocker.query("SELECT id FROM flights WHERE id=$1 FOR UPDATE", [flight.id]);
    pending = POST(request("orders", customer(quote.offer!, source)));
    await expect.poll(async () => {
      await blocker.query("SELECT pg_stat_clear_snapshot()");
      return (await blocker.query("SELECT pid FROM pg_stat_activity WHERE wait_event_type='Lock'")).rowCount;
    }).toBe(1);
    expect(Date.now()).toBeLessThan(deadline.getTime());
    await blocker.query("SELECT pg_sleep_until($1::timestamptz)", [deadline]);
  } finally {
    await blocker.query("ROLLBACK");
    blocker.release();
  }
  const response = await pending;
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ error: { code: "NO_SPACE", quote: { reason: "NO_FLIGHTS" } } });
  expect(await db.$count(orders, eq(orders.flightId, flight.id))).toBe(0);
});
