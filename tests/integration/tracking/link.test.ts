import "../order/session";
import { POST as getStatus } from "@/app/api/track/route";
import { POST as update } from "@/app/api/dispatcher/orders/[id]/status/route";
import { POST as rotate } from "@/app/api/dispatcher/orders/[id]/link/route";
import { listOrders } from "@/server/dispatcher/queries";
import { replaceLink } from "@/server/tracking";
import { tokenHash } from "@/server/tracking/tokens";
import { cancelOrder } from "@/server/dispatcher/cancel";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { POST } from "@/app/api/orders/route";
import { getDb, orders } from "@/db";
import { quoteCart } from "@/server/orders";
import { cart, customer, request } from "../order/fixture";

test("Подтверждение включает защищённое отслеживание; повтор выдаёт тот же доступ", async () => {
  const input = { ...customer((await quoteCart(cart)).offer!), trackingToken: randomBytes(32).toString("hex") };
  const response = await POST(request("orders", input));
  expect(response.status).toBe(201);
  const first = await response.json();
  expect(first.data.trackingValid).toBe(true);
  expect(first.data.trackingProof).toHaveLength(64);
  const [saved] = await getDb().select().from(orders).where(eq(orders.key, input.key));
  expect(saved.trackingHash).toHaveLength(64);
  expect(JSON.stringify(saved).includes(input.trackingToken)).toBe(false);
  const retry = await POST(request("orders", input));
  expect(retry.status).toBe(200);
  expect((await retry.json()).data.trackingProof === first.data.trackingProof).toBe(true);

  const token = input.trackingToken + first.data.trackingProof;
  const lookup = (value: string) => getStatus(request("track", { token: value }));
  expect(saved.trackingHash === tokenHash(token)).toBe(true);
  const responseStatus = await lookup(token);
  expect(responseStatus.headers.get("cache-control")).toContain("no-store");
  const { data } = await responseStatus.json();
  expect(Object.keys(data).sort()).toEqual(["departureAt", "destination", "events", "number", "status"]);
  expect(data.number).toBe(saved.number);
  expect(data.events.map((e: { status: string }) => e.status)).toEqual(["confirmed"]);
  expect(/Заказчик|Коробка|@example|trackingHash|totalKop/.test(JSON.stringify(data))).toBe(false);
  const invalid = await lookup(saved.number);
  expect(invalid.status).toBe(404);
  const neutral = await invalid.json();
  for (const value of ["", input.trackingToken, "a".repeat(128), saved.trackingHash!]) {
    expect(await (await lookup(value)).json()).toEqual(neutral);
  }
  const context = { params: Promise.resolve({ id: saved.id }) };
  expect((await rotate(request("link", { contact: input.contact }), context)).status).toBe(403);
  expect((await update(request("status", { status: "in_transit" }), context)).status).toBe(403);
  const page = await listOrders(saved.flightId, { page: 1 });
  if (!page.ok) throw new Error("Нет данных рейса");
  const version = page.data.orders.find(o => o.id === saved.id)!.linkVersion;
  expect((await replaceLink(saved.id, "another@example.invalid", version)).ok).toBe(false);
  expect((await lookup(token)).status).toBe(200);
  const pair = await Promise.all([1, 2].map(() => replaceLink(saved.id, " TEST@EXAMPLE.INVALID ", version)));
  expect(pair.filter(r => r.ok)).toHaveLength(1);
  const winner = pair.find(r => r.ok)!;
  expect(pair.find(r => !r.ok)?.error.code).toBe("CONFLICT");
  expect((await lookup(token)).status).toBe(404);
  const replay = await POST(request("orders", input));
  expect(replay.status).toBe(200);
  const replayed = (await replay.json()).data;
  expect(replayed.number).toBe(saved.number);
  expect(replayed.trackingValid).toBe(false);
  expect(replayed.trackingProof).toBeUndefined();
  expect((await lookup(token)).status).toBe(404);
  expect((await lookup(winner.data.token)).status).toBe(200);
  expect((await cancelOrder(saved.id)).ok).toBe(true);
  const cancelled = (await (await lookup(winner.data.token)).json()).data;
  expect(cancelled.status).toBe("cancelled");
  expect(cancelled.events.map((e: { status: string }) => e.status)).toEqual(["confirmed", "cancelled"]);
});

test("Короткий секрет отклоняется до резерва", async () => {
  const input = { ...customer((await quoteCart(cart)).offer!), trackingToken: "abc" };
  expect((await POST(request("orders", input))).status).toBe(422);
  expect(await getDb().$count(orders, eq(orders.key, input.key))).toBe(0);
});
