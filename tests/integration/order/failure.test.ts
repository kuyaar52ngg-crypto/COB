import "./session";
import { expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { flights, getDb, orderItems, orders, rateLimits, statusEvents } from "@/db";
import { quoteCart } from "@/server/orders";
import { POST } from "@/app/api/orders/route";
import { cart, customer, request } from "./fixture";

test("ошибка записи события откатывает заявку, позиции и остатки, но учитывает попытку", async () => {
  const db = getDb();
  const quote = await quoteCart(cart);
  const input = customer(quote.offer!);
  const send = () => POST(request("orders", input));
  const state = async () => ({
    orders: await db.$count(orders), items: await db.$count(orderItems), events: await db.$count(statusEvents),
    flight: await db.select().from(flights).where(eq(flights.id, quote.flight!.id)),
  });
  const before = await state();
  await db.$client.query(`
    CREATE FUNCTION reject_event() RETURNS TRIGGER LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'test failure'; END $$;
    CREATE CONSTRAINT TRIGGER reject_commit AFTER INSERT ON status_events
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION reject_event();
  `);
  try {
    const response = await send();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, error: { code: "UNAVAILABLE", message: expect.any(String) } });
    expect(await state()).toEqual(before);
    expect(await db.$count(rateLimits)).toBe(1);
  } finally {
    await db.$client.query("DROP TRIGGER reject_commit ON status_events; DROP FUNCTION reject_event()");
  }
  expect((await send()).status).toBe(201);
  for (let attempt = 3; attempt <= 20; attempt++) {
    expect((await send()).status).toBe(200);
  }
  const blocked = await POST(request("orders", input, { "x-forwarded-for": "192.0.2.1" }));
  expect(blocked.status).toBe(429);
  expect(await blocked.json()).toMatchObject({ error: { code: "RATE_LIMIT" } });
});
