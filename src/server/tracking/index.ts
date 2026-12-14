import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { directions, flights, getDb, orders, statusEvents } from "@/db";
import type { Result, Tracking } from "@/lib/contracts";
import { normalizeContact } from "@/lib/order";
import { linkVersion, tokenHash } from "./tokens";

type NextStatus = "in_transit" | "delivered";
const missing = { ok: false, error: { code: "NOT_FOUND", message: "Заявка не найдена." } } as const;
const invalidLink = { ok: false, error: { code: "NOT_FOUND", message: "Ссылка недействительна. Запросите новую у диспетчера." } } as const;

export async function track(token?: string): Promise<Result<Tracking>> {
  if (!token || !/^[a-f0-9]{128}$/.test(token)) return invalidLink;
  // Одна выборка: статус и события относятся к одному снимку, без контакта и состава.
  const rows = await getDb().select({
    number: orders.number, status: orders.status, departureAt: flights.departureAt,
    name: directions.name, lat: directions.lat, lng: directions.lng,
    step: statusEvents.status, at: statusEvents.at,
  }).from(orders)
    .innerJoin(flights, eq(orders.flightId, flights.id))
    .innerJoin(directions, eq(flights.directionId, directions.id))
    .innerJoin(statusEvents, eq(orders.id, statusEvents.orderId))
    .where(eq(orders.trackingHash, tokenHash(token))).orderBy(statusEvents.at);
  if (!rows.length) return invalidLink;
  const { number, status, departureAt, name, lat, lng } = rows[0];
  return { ok: true, data: {
    number, status, departureAt: departureAt.toISOString(), destination: { name, lat, lng },
    events: rows.map(({ step, at }) => ({ status: step, at: at.toISOString() })),
  } };
}

export async function advance(id: string, status: NextStatus): Promise<Result<{ status: NextStatus }>> {
  return getDb().transaction<Result<{ status: NextStatus }>>(async tx => {
    const [order] = await tx.select({ status: orders.status, flightId: orders.flightId })
      .from(orders).where(eq(orders.id, id)).for("update");
    if (!order) return missing;
    const expected = status === "in_transit" ? "confirmed" : "in_transit";
    if (order.status !== expected) {
      return { ok: false, error: { code: "CONFLICT", message: "Переход недоступен. Обновите список заявок." } };
    }
    const [departed] = await tx.select({ id: flights.id }).from(flights)
      .where(and(eq(flights.id, order.flightId), sql`${flights.departureAt} <= clock_timestamp()`));
    if (!departed) {
      return { ok: false, error: { code: "CONFLICT", message: "Время отправления ещё не наступило." } };
    }
    await tx.update(orders).set({ status }).where(eq(orders.id, id));
    await tx.insert(statusEvents).values({ orderId: id, status, at: sql`clock_timestamp()` });
    return { ok: true, data: { status } };
  });
}

export async function replaceLink(id: string, contact: string, version: string): Promise<Result<{ token: string }>> {
  return getDb().transaction<Result<{ token: string }>>(async tx => {
    const [row] = await tx.select({
      contact: orders.contact, kind: orders.contactKind, hash: orders.trackingHash,
    }).from(orders).where(eq(orders.id, id)).for("update");
    if (!row) return missing;
    if (normalizeContact(row.kind, contact) !== row.contact) {
      return { ok: false, error: { code: "VALIDATION", message: "Контакт не совпадает с указанным в заявке." } };
    }
    if (linkVersion(id, row.hash) !== version) {
      return { ok: false, error: { code: "CONFLICT", message: "Ссылку уже заменили. Обновите список заявок." } };
    }
    const token = randomBytes(64).toString("hex");
    await tx.update(orders).set({ trackingHash: tokenHash(token) }).where(eq(orders.id, id));
    return { ok: true, data: { token } };
  });
}
