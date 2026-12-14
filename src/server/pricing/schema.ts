import { sql } from "drizzle-orm";
import { bigint, boolean, check, integer, pgTable, text } from "drizzle-orm/pg-core";
import { directions, orders } from "../../db/schema";

const parameters = () => ({
  distanceKm: integer("distance_km").notNull(),
  fuelPriceKop: integer("fuel_price_kop").notNull(),
  consumptionCentiL: integer("consumption_centi_l").notNull(),
});

export const deliveryTariffs = pgTable("delivery_tariffs", {
  directionId: text("direction_id").primaryKey().references(() => directions.id, { onDelete: "cascade" }),
  ...parameters(),
  revision: integer("revision").notNull(),
  enabled: boolean("enabled").notNull(),
}, t => [
  check("delivery_tariffs_values", sql`
    ${t.distanceKm} BETWEEN 1 AND 50000 AND ${t.fuelPriceKop} BETWEEN 1 AND 1000000
    AND ${t.consumptionCentiL} BETWEEN 1 AND 50000 AND ${t.revision} > 0
  `),
]).enableRLS();

export const orderTariffs = pgTable("order_tariffs", {
  orderId: text("order_id").primaryKey().references(() => orders.id, { onDelete: "cascade" }),
  ...parameters(),
  fuelKop: bigint("fuel_kop", { mode: "number" }).notNull(),
}, t => [
  check("order_tariffs_values", sql`
    ${t.distanceKm} BETWEEN 1 AND 50000 AND ${t.fuelPriceKop} BETWEEN 1 AND 1000000
    AND ${t.consumptionCentiL} BETWEEN 1 AND 50000 AND ${t.fuelKop} BETWEEN 0 AND 9007199254740991
  `),
]).enableRLS();
