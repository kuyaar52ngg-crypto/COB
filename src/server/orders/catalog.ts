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

export async function getCatalog(): Promise<Catalog> {
  // A single read-only statement provides a consistent snapshot without several
  // network round trips to the serverless database.
  const { rows: [row] } = await getDb().execute<{ catalog: Catalog }>(`
    WITH public_directions AS (
      SELECT id, name, district, lat, lng, active
      FROM directions WHERE active
    ), public_products AS (
      SELECT id, name, unit, inside, inside_unit AS "insideUnit", image,
        price_kop AS "priceKop", weight_g AS "weightG", volume_cm3 AS "volumeCm3", position
      FROM products WHERE available
    ), public_flights AS (
      SELECT f.id, f.direction_id AS "directionId", f.departure_at AS "departureAt",
        f.remaining_g AS "remainingG", f.remaining_cm3 AS "remainingCm3"
      FROM flights f JOIN public_directions d ON d.id = f.direction_id
      WHERE f.open AND f.departure_at > statement_timestamp()
    )
    SELECT jsonb_build_object(
      'directions', COALESCE((SELECT jsonb_agg(to_jsonb(d) ORDER BY district, name) FROM public_directions d), '[]'::jsonb),
      'products', COALESCE((SELECT jsonb_agg(to_jsonb(p) - 'position' ORDER BY position, id) FROM public_products p), '[]'::jsonb),
      'flights', COALESCE((SELECT jsonb_agg(to_jsonb(f) ORDER BY "departureAt") FROM public_flights f), '[]'::jsonb)
    ) AS catalog
  `);
  const { directions, products, flights } = row.catalog;
  return { directions, products, flights: flights.map(flight => ({
    ...flight, departureAt: new Date(flight.departureAt).toISOString(),
  })) };
}
