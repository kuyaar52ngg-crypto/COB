import { test, expect } from "vitest";
import { eq } from "drizzle-orm";
import { flights, getDb, orders } from "@/db";
import { POST } from "@/app/api/quote/route";
import { cart, request } from "./fixture";

test("А2. Расчёт из БД не доверяет клиентским ценам и не резервирует место", async () => {
  const db = getDb();
  const route = () => db.select().from(flights)
    .where(eq(flights.directionId, cart.directionId)).orderBy(flights.departureAt);
  const before = await route();
  const input = { ...cart, items: [{ ...cart.items[0], priceKop: 1, weightG: 1 }, ...cart.items.slice(1)] };
  for (const body of [cart, input]) {
    const response = await POST(request("quote", body));
    expect(await response.json()).toMatchObject({
      ok: true,
      data: {
        totals: { goodsKop: 408000, totalKop: 908000, weightG: 40000, volumeCm3: 200000 },
        skipped: { id: before[0].id, remainingG: 100000, remainingCm3: 150000 },
        flight: { id: before[1].id, departureAt: before[1].departureAt.toISOString() },
        reason: null, offer: expect.any(String),
      },
    });
  }
  expect(await route()).toEqual(before);
  expect(await db.$count(orders)).toBe(2);
});

test("контроль источника, типа, длины тела без Content-Length и адресных ошибок", async () => {
  const foreign = request("quote", cart, { origin: "https://example.invalid", "x-forwarded-host": "example.invalid" });
  expect((await POST(foreign)).status).toBe(403);
  expect((await POST(request("quote", cart, { "content-type": "text/plain" }))).status).toBe(415);
  expect((await POST(request("quote", { text: "я".repeat(70_000) }))).status).toBe(413);
  const response = await POST(request("quote", { ...cart, items: [{ ...cart.items[2], quantity: 1.5 }] }));
  expect(response.status).toBe(422);
  expect(await response.json()).toMatchObject({
    ok: false, error: { code: "VALIDATION", fields: { "items.0.quantity": expect.stringMatching(/целое/) } },
  });
  expect(response.headers.get("cache-control")).toContain("no-store");
});
