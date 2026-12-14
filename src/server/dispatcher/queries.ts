import { linkVersion } from "@/server/tracking/tokens";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { directions, flights, getDb, orderItems, orders, statusEvents } from "@/db";
import type { z } from "zod";
import type { flightQuery } from "@/components/dispatcher/validation";

const pageSize = 10;
const flightColumns = {
  id: flights.id, directionId: flights.directionId, name: directions.name, active: directions.active,
  departureAt: flights.departureAt, remainingG: flights.remainingG, remainingCm3: flights.remainingCm3,
  departed: sql<boolean>`${flights.departureAt} <= statement_timestamp()`,
  orderCount: sql<number>`(SELECT count(*)::int FROM ${orders} WHERE ${orders.flightId} = ${flights.id})`,
};
const toJson = <T extends { departureAt: Date }>({ departureAt, ...columns }: T) => ({
  ...columns, departureAt: departureAt.toISOString(),
});

export function listOrders(id: string, { page }: { page: number }) {
  return getDb().transaction(async tx => {
    const [row] = await tx.select(flightColumns).from(flights)
      .innerJoin(directions, eq(flights.directionId, directions.id)).where(eq(flights.id, id));
    if (!row) return { ok: false, error: { code: "NOT_FOUND", message: "Рейс не найден." } } as const;
    const selected = await tx.select({
      id: orders.id, number: orders.number, name: orders.name, contact: orders.contact,
      contactKind: orders.contactKind, status: orders.status, totalKop: orders.totalKop,
      weightG: orders.weightG, volumeCm3: orders.volumeCm3, trackingHash: orders.trackingHash,
    }).from(orders).where(eq(orders.flightId, id)).orderBy(desc(orders.createdAt), orders.id)
      .limit(pageSize).offset((page - 1) * pageSize);
    const ids = selected.map(order => order.id);
    const items = await tx.select({
      orderId: orderItems.orderId, kind: orderItems.kind, name: orderItems.name, quantity: orderItems.quantity,
      unit: orderItems.unit, inside: orderItems.inside, insideUnit: orderItems.insideUnit,
      weightG: orderItems.weightG, volumeCm3: orderItems.volumeCm3, priceKop: orderItems.priceKop,
    }).from(orderItems).where(inArray(orderItems.orderId, ids)).orderBy(orderItems.name, orderItems.id);
    const events = await tx.select({ orderId: statusEvents.orderId, status: statusEvents.status, at: statusEvents.at })
      .from(statusEvents).where(inArray(statusEvents.orderId, ids)).orderBy(statusEvents.at);
    const entries = selected.map(({ trackingHash, ...order }) => ({
      ...order, linkVersion: linkVersion(order.id, trackingHash), items: items.filter(item => item.orderId === order.id),
      events: events.filter(event => event.orderId === order.id).map(({ status, at }) => ({ status, at: at.toISOString() })),
    }));
    return { ok: true, data: { flight: toJson(row), orders: entries, page, pages: Math.ceil(row.orderCount / pageSize) } } as const;
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export type OrderPage = Extract<Awaited<ReturnType<typeof listOrders>>, { ok: true }>["data"];
export type FlightRow = OrderPage["flight"];

export async function listDirections() {
  const rows = await getDb().select().from(directions);
  return { ok: true, data: rows.sort((a, b) => a.name.localeCompare(b.name, "ru")) } as const;
}

export function listFlights({ directionId, date, page }: z.output<typeof flightQuery>) {
  const filter = and(directionId ? eq(flights.directionId, directionId) : undefined,
    date ? eq(flights.localDate, date) : undefined);
  return getDb().transaction(async tx => {
    const [{ total }] = await tx.select({ total: count() }).from(flights).where(filter);
    const rows = await tx.select(flightColumns).from(flights)
      .innerJoin(directions, eq(flights.directionId, directions.id)).where(filter)
      .orderBy(flightColumns.departed, flights.departureAt, desc(flightColumns.orderCount), directions.name, flights.id)
      .limit(pageSize).offset((page - 1) * pageSize);
    return { ok: true, data: { flights: rows.map(toJson), page, pages: Math.ceil(total / pageSize), total } } as const;
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export type FlightPage = Awaited<ReturnType<typeof listFlights>>["data"];
