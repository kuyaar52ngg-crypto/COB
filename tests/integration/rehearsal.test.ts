import { expect, test } from "vitest";
import { getDb } from "@/db";
import { CHOKURDAKH_ID } from "@/db/directions";
import { seedDatabase } from "@/db/seed";

test("Б3 дважды: загрузка заявками, прошлый пример и свободный третий рейс", async () => {
  const db = getDb();
  await seedDatabase(db, "b3");
  await seedDatabase(db, "b3");
  const { rows } = await db.$client.query(`
    SELECT f.departure_at, f.remaining_g, f.remaining_cm3,
      4000000 - coalesce(sum(i.weight_g * i.quantity),0)::int AS free_g,
      16000000 - coalesce(sum(i.volume_cm3 * i.quantity),0)::int AS free_cm3,
      count(e.id)::int AS events, bool_and(o.created_at < f.departure_at) AS on_time
    FROM flights f LEFT JOIN orders o ON o.flight_id = f.id AND o.status='confirmed'
    LEFT JOIN order_items i ON i.order_id=o.id
    LEFT JOIN status_events e ON e.order_id=o.id AND e.status='confirmed'
    WHERE f.direction_id=$1 GROUP BY f.id ORDER BY f.departure_at
  `, [CHOKURDAKH_ID]);
  expect(rows.map(r => [r.remaining_g, r.remaining_cm3, r.events])).toEqual([
    [2000000, 8000000, 1], [100000, 150000, 2], [100000, 300000, 1], [4000000, 16000000, 0],
  ]);
  expect(rows[0].departure_at.getTime()).toBeLessThan(Date.now());
  expect(rows[1].departure_at.getTime()).toBeGreaterThan(Date.now());
  for (const [index, row] of rows.entries()) {
    expect([row.free_g, row.free_cm3]).toEqual([row.remaining_g, row.remaining_cm3]);
    if (row.events) expect(row.on_time).toBe(true);
    if (index) expect(row.departure_at - rows[index - 1].departure_at).toBe(604800000);
  }
});
