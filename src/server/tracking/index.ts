import "server-only";
import { randomBytes } from "node:crypto";
import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { directions, flights, getDb, orders, statusEvents } from "@/db";
import type { Result, TrackedOrder, Tracking } from "@/lib/contracts";
import { normalizeContact } from "@/lib/order";
import { isTrackingOrderId, parseTrackingToken } from "@/lib/tracking-link";
import { ownedOrders } from "@/server/account";
import { createOwnerLinkToken, linkVersion, tokenHash, verifyOwnerLinkSignature } from "./tokens";

type NextStatus = "in_transit" | "delivered";
const missing = { ok: false, error: { code: "NOT_FOUND", message: "Заявка не найдена." } } as const;
const invalidLink = { ok: false, error: { code: "NOT_FOUND", message: "Ссылка недействительна. Запросите новую у диспетчера." } } as const;

const trackingColumns = {
  number: orders.number, status: orders.status, departureAt: flights.departureAt, name: directions.name,
};

function readTracking(where: SQL) {
  // Статус, этапы и текущая версия ссылки относятся к одному снимку.
  return getDb().select({
    ...trackingColumns, lat: directions.lat, lng: directions.lng,
    ownerId: orders.ownerId, hash: orders.trackingHash,
    step: statusEvents.status, at: statusEvents.at,
  }).from(orders)
    .innerJoin(flights, eq(flights.id, orders.flightId))
    .innerJoin(directions, eq(directions.id, flights.directionId))
    .innerJoin(statusEvents, eq(statusEvents.orderId, orders.id))
    .where(where).orderBy(statusEvents.at);
}

function trackingResult(rows: Awaited<ReturnType<typeof readTracking>>): Result<Tracking> {
  const { number, status, departureAt, name, lat, lng } = rows[0];
  return { ok: true, data: {
    number, status, departureAt: departureAt.toISOString(), destination: { name, lat, lng },
    events: rows.map(({ step, at }) => ({ status: step, at: at.toISOString() })),
  } };
}

function ownedShipment(id: string, ownerId: string) {
  return sql<boolean>`${eq(orders.id, id)} AND ${ownedOrders(ownerId)}`;
}

export async function track(token?: string): Promise<Result<Tracking>> {
  const access = parseTrackingToken(token);
  if (!access) return invalidLink;
  const rows = await readTracking(access.kind === "legacy"
    ? eq(orders.trackingHash, tokenHash(access.token))
    : eq(orders.id, access.id));
  if (!rows.length) return invalidLink;
  const { ownerId, hash } = rows[0];
  if (access.kind === "owner"
    && (!ownerId || !verifyOwnerLinkSignature(access.signature, access.id, ownerId, hash))) return invalidLink;
  return trackingResult(rows);
}

export async function listOwnedTracking(ownerId: string): Promise<Result<TrackedOrder[]>> {
  const rows = await getDb().select({ id: orders.id, ...trackingColumns }).from(orders)
    .innerJoin(flights, eq(flights.id, orders.flightId))
    .innerJoin(directions, eq(directions.id, flights.directionId))
    .where(ownedOrders(ownerId)).orderBy(desc(orders.createdAt), orders.id);
  return { ok: true, data: rows.map(({ name, departureAt, ...row }) => ({
    ...row, departureAt: departureAt.toISOString(), destination: name,
  })) };
}

export async function trackOwned(id: string, ownerId: string): Promise<Result<Tracking>> {
  if (!isTrackingOrderId(id)) return missing;
  const rows = await readTracking(ownedShipment(id, ownerId));
  return rows.length ? trackingResult(rows) : missing;
}

export async function shareOwned(id: string, ownerId: string): Promise<Result<{ token: string }>> {
  if (!isTrackingOrderId(id)) return missing;
  const [row] = await getDb().select({ hash: orders.trackingHash }).from(orders)
    .where(ownedShipment(id, ownerId));
  return row ? { ok: true, data: { token: createOwnerLinkToken(id, ownerId, row.hash) } } : missing;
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
