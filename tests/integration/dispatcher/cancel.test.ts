import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { flights, getDb, orders, statusEvents } from "@/db";
import { cancelOrder } from "@/server/dispatcher/cancel";

test("две одновременные отмены и повтор освобождают один резерв", async () => {
  const db = getDb();
  const [order] = await db.select().from(orders).where(eq(orders.weightG, 2_000_000));
  const expected = { ok: true, data: { status: "cancelled" } };
  expect(await Promise.all([cancelOrder(order.id), cancelOrder(order.id)])).toEqual([expected, expected]);
  expect(await cancelOrder(order.id)).toEqual(expected);
  const [flight] = await db.select().from(flights).where(eq(flights.id, order.flightId));
  expect([flight.remainingG, flight.remainingCm3]).toEqual([2_100_000, 8_150_000]);
  const history = await db.select({ status: statusEvents.status }).from(statusEvents)
    .where(eq(statusEvents.orderId, order.id)).orderBy(statusEvents.at);
  expect(history.map(event => event.status)).toEqual(["confirmed", "cancelled"]);
  expect(await cancelOrder(order.number)).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
});

test("сбой записи события откатывает отмену, после отправления и в пути отмена запрещена", async () => {
  const db = getDb();
  const [order] = await db.select().from(orders).where(eq(orders.weightG, 1_900_000));
  const flight = () => db.select().from(flights).where(eq(flights.id, order.flightId));
  const before = await flight();
  await db.$client.query(`
    CREATE FUNCTION reject_cancel() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'forced rollback'; END;
    $$ LANGUAGE plpgsql;
    CREATE TRIGGER fail_cancel BEFORE INSERT ON status_events FOR EACH ROW EXECUTE FUNCTION reject_cancel()
  `);
  try {
    expect(await cancelOrder(order.id)).toMatchObject({ ok: false, error: { code: "UNAVAILABLE" } });
  } finally {
    await db.$client.query("DROP TRIGGER fail_cancel ON status_events");
  }
  expect(await flight()).toEqual(before);
  expect(await db.select().from(orders).where(eq(orders.id, order.id))).toEqual([order]);
  const rejected = { ok: false, error: { code: "CONFLICT" } };
  await db.update(orders).set({ status: "in_transit" }).where(eq(orders.id, order.id));
  expect(await cancelOrder(order.id)).toMatchObject(rejected);
  await db.update(orders).set({ status: "confirmed" }).where(eq(orders.id, order.id));

  const lock = await db.$client.connect();
  try {
    await lock.query("BEGIN");
    await lock.query(`UPDATE flights SET departure_at = clock_timestamp() - interval '1 minute',
      local_date = ((clock_timestamp() - interval '1 minute') AT TIME ZONE 'Asia/Yakutsk')::date,
      week_start = date_trunc('week',(clock_timestamp() - interval '1 minute') AT TIME ZONE 'Asia/Yakutsk')::date
      WHERE id = $1`, [order.flightId]);
    const pending = cancelOrder(order.id);
    await expect.poll(async () => (await db.$client.query(
      "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND $1 = ANY(pg_blocking_pids(pid))",
      [(await lock.query("SELECT pg_backend_pid() AS pid")).rows[0].pid],
    )).rowCount).toBe(1);
    await lock.query("COMMIT");
    expect(await pending).toMatchObject(rejected);
  } finally {
    await lock.query("ROLLBACK");
    lock.release();
  }
  expect((await flight())[0].remainingG).toBe(before[0].remainingG);
});
