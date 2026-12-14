import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { directions, flights, products, getDb, type Transaction } from "@/db";
import type { Catalog, Flight } from "@/lib/contracts";

export async function readProducts(tx: Transaction, ids?: string[], lock = false) {
  const query = tx.select({
    id: products.id, name: products.name, unit: products.unit, inside: products.inside,
    insideUnit: products.insideUnit, image: products.image, priceKop: products.priceKop,
    weightG: products.weightG, volumeCm3: products.volumeCm3,
  }).from(products).where(and(eq(products.available, true), ids && inArray(products.id, ids)))
    .orderBy(...(lock ? [products.id] : [products.position, products.id]));
  return lock ? query.for("share") : query;
}

export async function schedule(tx: Transaction, directionId?: string): Promise<Flight[]> {
  const rows = await tx.select({
    id: flights.id, directionId: flights.directionId, departureAt: flights.departureAt,
    remainingG: flights.remainingG, remainingCm3: flights.remainingCm3,
  }).from(flights).innerJoin(directions, eq(directions.id, flights.directionId)).where(and(
    eq(directions.active, true), eq(flights.open, true),
    sql`${flights.departureAt} > statement_timestamp()`,
    directionId ? eq(flights.directionId, directionId) : undefined,
  )).orderBy(flights.departureAt);
  return rows.map(row => ({ ...row, departureAt: row.departureAt.toISOString() }));
}

export const readOptions = { isolationLevel: "repeatable read", accessMode: "read only" } as const;

export function getCatalog(): Promise<Catalog> {
  return getDb().transaction(async tx => ({
    directions: await tx.select({
      id: directions.id, name: directions.name, district: directions.district,
      lat: directions.lat, lng: directions.lng, active: directions.active,
    }).from(directions).where(eq(directions.active, true)).orderBy(directions.district, directions.name),
    products: await readProducts(tx),
    flights: await schedule(tx),
  }), readOptions);
}
