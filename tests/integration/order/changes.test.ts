import "./session";
import { expect, test } from "vitest";
import { eq, sql } from "drizzle-orm";
import { directions, flights, getDb, orders, products } from "@/db";
import { quoteCart } from "@/server/orders";
import { POST } from "@/app/api/orders/route";
import { cart, customer, request } from "./fixture";

test("цена, характеристики, дата, доступность, направление и состав требуют повторного согласия", async () => {
  const db = getDb();
  const quote = await quoteCart(cart);
  const input = customer(quote.offer!);
  const target = eq(flights.id, quote.flight!.id);
  const oil = eq(products.id, "oil");
  const send = async (body = input) => {
    const response = await POST(request("orders", body));
    expect(response.status).toBe(409);
    expect(await db.$count(orders, eq(orders.key, input.key))).toBe(0);
    const [flight] = await db.select().from(flights).where(target);
    expect(flight).toMatchObject({ remainingG: 4000000, remainingCm3: 16000000 });
    const { error } = await response.json();
    expect(error.code).toBe("OFFER_CHANGED");
    return error;
  };
  expect((await send({ ...input, items: input.items.slice(1) })).quote.offer).not.toBe(input.offer);
  await db.update(products).set({ priceKop: 170000 }).where(oil);
  expect((await send()).quote.totals.totalKop).toBe(888000);
  await db.update(products).set({ priceKop: 180000, inside: 11 }).where(oil);
  expect((await send()).quote.offer).not.toBe(input.offer);
  await db.update(products).set({ inside: 12 }).where(oil);
  await db.update(flights).set({ departureAt: sql`departure_at + interval '1 hour'` }).where(target);
  expect((await send()).quote.flight.departureAt).not.toBe(quote.flight!.departureAt);
  await db.update(products).set({ available: false }).where(oil);
  expect((await send()).fields["items.0.productId"]).toMatch(/недоступен/);
  await db.update(directions).set({ active: false }).where(eq(directions.id, cart.directionId));
  expect((await send()).fields.directionId).toMatch(/недоступно/);
});
