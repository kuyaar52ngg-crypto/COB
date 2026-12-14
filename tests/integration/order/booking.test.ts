import "./session";
import { eq } from "drizzle-orm";
import { test, expect } from "vitest";
import { getDb, directions, flights, orders, products, orderItems, statusEvents } from "@/db";
import { quoteCart } from "@/server/orders";
import { POST } from "@/app/api/orders/route";
import { cart, customer, request } from "./fixture";

test("А3. Номер, итог, два остатка, снимки фасовок, событие подтверждения", async () => {
  const db = getDb();
  const quote = await quoteCart(cart);
  const input = customer(quote.offer!);
  const response = await POST(request("orders", input));
  expect(response.status).toBe(201);
  const [saved] = await db.select().from(orders).where(eq(orders.key, input.key));
  expect(await response.json()).toEqual({
    ok: true, data: { number: saved.number, departureAt: quote.flight!.departureAt, totalKop: 908000 },
  });
  const route = await db.select().from(flights)
    .where(eq(flights.directionId, cart.directionId)).orderBy(flights.departureAt);
  expect(route).toMatchObject([
    { remainingG: 100000, remainingCm3: 150000 },
    { remainingG: 3960000, remainingCm3: 15800000 },
  ]);
  expect(await db.select().from(statusEvents).where(eq(statusEvents.orderId, saved.id)))
    .toMatchObject([{ status: "confirmed" }]);
  await db.update(products).set({ inside: 1, name: "Другое", priceKop: 10 }).where(eq(products.id, "oil"));
  const snapshots = await db.select().from(orderItems).where(eq(orderItems.orderId, saved.id));
  expect(snapshots).toHaveLength(3);
  expect(snapshots.find(s => s.productId === "oil")).toMatchObject({
    name: "Масло Sunny Gold", quantity: 2, unit: "ящик", insideUnit: "бутылка", inside: 12,
    priceKop: 180000, weightG: 12000, volumeCm3: 40000,
  });
});

test("параллельные повторы, потеря ответа, закрытый рейс и конфликт данных", async () => {
  const db = getDb();
  const quote = await quoteCart(cart);
  const input = customer(quote.offer!);
  const same = {
    ...input, contact: " TEST@EXAMPLE.INVALID ", name: " Заказчик ",
    items: [...cart.items.slice(0, 2), { ...cart.items[2], volumeM3: "0.1" }],
  };
  const send = (body: unknown) => POST(request("orders", body));
  const pair = await Promise.all([send(input), send(same)]);
  expect(pair.map(r => r.status).sort()).toEqual([200, 201]);
  const first = await pair[0].json();
  expect(await pair[1].json()).toEqual(first);
  await db.update(flights).set({ open: false }).where(eq(flights.id, quote.flight!.id));
  expect(await (await send(input)).json()).toEqual(first);
  const conflict = await send({ ...input, contact: "other@example.invalid" });
  expect(conflict.status).toBe(409);
  expect(await conflict.json()).toEqual({
    ok: false, error: { code: "KEY_CONFLICT", message: expect.any(String) },
  });
  expect(await db.$count(orders, eq(orders.key, input.key))).toBe(1);
});

test("форма не принимает дроби, экспоненты, пустые контакты и некорректные размеры", async () => {
  const route = (await getDb().select().from(directions)).find(d => d.id !== cart.directionId)!;
  const source = { ...cart, directionId: route.id };
  const input = customer((await quoteCart(source)).offer!, source);
  const bad = {
    ...input, contact: " ", items: [
      { ...cart.items[0], quantity: 0.5 },
      { ...cart.items[2], weightKg: "0", volumeM3: "-0.1" },
    ],
  };
  const response = await POST(request("orders", bad));
  expect(response.status).toBe(422);
  expect((await response.json()).error.fields).toMatchObject({
    "items.0.quantity": expect.any(String), "items.1.weightKg": expect.any(String),
    "items.1.volumeM3": expect.any(String), contact: expect.any(String),
  });
  for (const value of ["2e0", "2.00000000000000001"]) {
    const template = request("orders", input);
    const raw = JSON.stringify(input).replace('"quantity":2', '"quantity":' + value);
    const invalid = await POST(new Request(template.url, { method: "POST", headers: template.headers, body: raw }));
    expect(invalid.status).toBe(422);
    expect((await invalid.json()).error.fields["items.0.quantity"]).toMatch(/целое/);
  }
  expect(await getDb().$count(orders, eq(orders.key, input.key))).toBe(0);
});
