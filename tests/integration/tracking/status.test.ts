import { eq, lt, sql } from "drizzle-orm";
import { test, expect, vi } from "vitest";
import { flights, getDb, orders, statusEvents } from "@/db";
import { seedDatabase } from "@/db/seed";
import { POST as update } from "@/app/api/dispatcher/orders/[id]/status/route";
import { POST as rotate } from "@/app/api/dispatcher/orders/[id]/link/route";
import { cancelOrder } from "@/server/dispatcher/cancel";
import { linkVersion } from "@/server/tracking/tokens";
import { track } from "@/server/tracking";
import { request } from "../order/fixture";

const session = vi.hoisted(() => ({ active: false }));
vi.mock("@/auth", () => ({ auth: async () => session.active ? { user: { role: "dispatcher" } } : null }));

test("Права, время отправления, история и конкурентное изменение статуса без возврата мест", async () => {
  const db = getDb();
  const [future] = await db.select().from(orders).limit(1);
  const context = (id: string) => ({ params: Promise.resolve({ id }) });
  const change = (id: string, status: string) => update(request("status", { status }), context(id));
  expect((await change(future.id, "in_transit")).status).toBe(401);
  expect((await rotate(request("link", { contact: future.contact }), context(future.id))).status).toBe(401);
  session.active = true;
  expect((await change(future.id, "in_transit")).status).toBe(409);
  expect((await change(future.id, "cancelled")).status).toBe(422);
  expect((await cancelOrder(future.id)).ok).toBe(true);
  expect((await change(future.id, "in_transit")).status).toBe(409);

  await seedDatabase(db, "a");
  const [past] = await db.select().from(flights).where(lt(flights.departureAt, sql`now()`));
  const [order] = await db.select().from(orders).where(eq(orders.flightId, past.id));
  expect((await rotate(request("link", { contact: order.contact }), context(order.id))).status).toBe(422);
  const version = linkVersion(order.id, order.trackingHash);
  const linkRequest = request("link", { contact: order.contact, version });
  const issued = await rotate(linkRequest, context(order.id));
  expect(issued.status).toBe(200);
  expect((await rotate(request("link", { contact: order.contact, version }), context(order.id))).status).toBe(409);
  expect(issued.headers.get("cache-control")).toContain("no-store");
  const { token } = (await issued.json()).data;
  expect((await change(order.id, "delivered")).status).toBe(409);
  for (const next of ["in_transit", "delivered"]) {
    const attempts = await Promise.all([change(order.id, next), change(order.id, next)]);
    expect(attempts.map(r => r.status).sort()).toEqual([200, 409]);
    expect((await cancelOrder(order.id)).ok).toBe(false);
  }
  expect((await change(order.id, "in_transit")).status).toBe(409);
  const result = await track(token);
  if (!result.ok) throw new Error("Нет истории");
  expect(result.data.status).toBe("delivered");
  expect(result.data.events.map(event => event.status)).toEqual(["confirmed", "in_transit", "delivered"]);
  expect(await db.$count(statusEvents, eq(statusEvents.orderId, order.id))).toBe(3);
  expect((await db.select().from(flights).where(eq(flights.id, past.id)))[0]).toEqual(past);
});
