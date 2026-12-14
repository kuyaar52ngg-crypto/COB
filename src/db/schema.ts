import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import {
  bigint, boolean, check, date, doublePrecision, index, integer, pgTable, text,
  timestamp, uniqueIndex,
} from "drizzle-orm/pg-core";
import { CAPACITY_CM3, CAPACITY_G } from "../lib/format";

const id = () => text("id").primaryKey().$defaultFn(() => randomUUID());
const amount = (name: string) => bigint(name, { mode: "number" }).notNull();
const instant = (name: string) => timestamp(name, { withTimezone: true }).notNull();
const status = () => text("status", {
  enum: ["confirmed", "in_transit", "delivered", "cancelled"],
}).notNull();
const pack = () => ({
  name: text("name").notNull(),
  unit: text("unit").notNull(),
  inside: integer("inside").notNull(),
  insideUnit: text("inside_unit").notNull(),
  priceKop: amount("price_kop"),
  weightG: integer("weight_g").notNull(),
  volumeCm3: integer("volume_cm3").notNull(),
});

export const directions = pgTable("directions", {
  id: id(),
  name: text("name").notNull(),
  district: text("district").notNull(),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  active: boolean("active").notNull().default(true),
}, (t) => [
  uniqueIndex("directions_name_unique").on(
    sql`replace(lower(btrim(regexp_replace(${t.name}, '[[:space:]]+', ' ', 'g'))), 'ё', 'е')`,
  ),
  check("directions_location", sql`${t.lat} BETWEEN -90 AND 90 AND ${t.lng} BETWEEN -180 AND 180`),
  check("directions_names", sql`btrim(${t.name}) <> '' AND btrim(${t.district}) <> ''`),
]);

export const products = pgTable("products", {
  id: id(),
  ...pack(),
  image: text("image").notNull(),
  position: integer("position").notNull().default(0),
  available: boolean("available").notNull().default(true),
}, (t) => [
  check("products_values", sql`
    ${t.priceKop} BETWEEN 1 AND 9007199254740991 AND ${t.inside} > 0
    AND ${t.weightG} > 0 AND ${t.volumeCm3} > 0
  `),
]);

export const flights = pgTable("flights", {
  id: id(),
  directionId: text("direction_id").notNull().references(() => directions.id),
  departureAt: instant("departure_at"),
  localDate: date("local_date").notNull(),
  weekStart: date("week_start").notNull(),
  open: boolean("open").notNull().default(true),
  remainingG: integer("remaining_g").notNull().default(CAPACITY_G),
  remainingCm3: integer("remaining_cm3").notNull().default(CAPACITY_CM3),
}, (t) => [
  uniqueIndex("flights_date_unique").on(t.directionId, t.localDate),
  uniqueIndex("flights_week_unique").on(t.directionId, t.weekStart),
  check("flights_calendar", sql`
    ${t.localDate} = (${t.departureAt} AT TIME ZONE 'Asia/Yakutsk')::date
    AND ${t.weekStart} = date_trunc('week', ${t.localDate}::timestamp)::date
  `),
  check("flights_capacity", sql`
    ${t.remainingG} BETWEEN 0 AND 4000000 AND ${t.remainingCm3} BETWEEN 0 AND 16000000
  `),
  index("flights_schedule_idx").on(t.directionId, t.departureAt).where(sql`${t.open}`),
  index("flights_departure_idx").on(t.departureAt),
  index("flights_date_idx").on(t.localDate),
]);

export const users = pgTable("users", {
  id: id(),
  login: text("login").notNull().unique(),
  role: text("role", { enum: ["dispatcher", "customer", "admin"] }).notNull(),
  name: text("name"),
  active: boolean("active").notNull().default(true),
  passwordHash: text("password_hash").notNull(),
}, (t) => [
  check("users_login", sql`${t.login} <> '' AND ${t.login} = lower(btrim(${t.login}))`),
  check("users_role", sql`${t.role} IN ('dispatcher', 'admin') OR (${t.role} = 'customer' AND ${t.name} IS NOT NULL AND btrim(${t.name}) <> '')`),
]);

export const orders = pgTable("orders", {
  id: id(),
  ownerId: text("owner_id").references(() => users.id),
  number: text("number").notNull().unique(),
  flightId: text("flight_id").notNull().references(() => flights.id),
  status: status().default("confirmed"),
  name: text("name").notNull(),
  contactKind: text("contact_kind", { enum: ["phone", "telegram", "email"] }).notNull(),
  contact: text("contact").notNull(),
  weightG: integer("weight_g").notNull(),
  volumeCm3: integer("volume_cm3").notNull(),
  goodsKop: amount("goods_kop"),
  byWeightKop: amount("by_weight_kop"),
  byVolumeKop: amount("by_volume_kop"),
  shippingKop: amount("shipping_kop"),
  totalKop: amount("total_kop"),
  key: text("key").notNull().unique(),
  fingerprint: text("fingerprint").notNull(),
  trackingHash: text("tracking_hash").unique(),
  createdAt: instant("created_at").defaultNow(),
  demo: boolean("demo").notNull().default(false),
}, (t) => [
  index("orders_owner_idx").on(t.ownerId, t.createdAt),
  index("orders_flight_idx").on(t.flightId, t.createdAt, t.id),
  check("orders_status", sql`${t.status} IN ('confirmed', 'in_transit', 'delivered', 'cancelled')`),
  check("orders_contact_kind", sql`${t.contactKind} IN ('phone', 'telegram', 'email')`),
  check("orders_sizes", sql`
    ${t.weightG} BETWEEN 1 AND 4000000 AND ${t.volumeCm3} BETWEEN 1 AND 16000000
  `),
  check("orders_amounts", sql`
    ${t.goodsKop} >= 0 AND ${t.byWeightKop} >= 0 AND ${t.byVolumeKop} >= 0
    AND ${t.shippingKop} = greatest(${t.byWeightKop}, ${t.byVolumeKop})
    AND ${t.totalKop} = ${t.goodsKop} + ${t.shippingKop}
    AND ${t.totalKop} BETWEEN 0 AND 9007199254740991
  `),
]);

export const orderItems = pgTable("order_items", {
  id: id(),
  orderId: text("order_id").notNull().references(() => orders.id),
  kind: text("kind", { enum: ["product", "custom"] }).notNull(),
  productId: text("product_id").references(() => products.id),
  quantity: integer("quantity").notNull(),
  ...pack(),
}, (t) => [
  index("order_items_order_idx").on(t.orderId),
  index("order_items_product_idx").on(t.productId),
  check("order_items_dimensions", sql`
    ${t.weightG} > 0 AND ${t.volumeCm3} > 0 AND ${t.quantity} > 0 AND ${t.inside} > 0
  `),
  check("order_items_origin", sql`
    (${t.kind} = 'product' AND ${t.productId} IS NOT NULL AND ${t.priceKop} BETWEEN 1 AND 9007199254740991)
    OR (${t.kind} = 'custom' AND ${t.productId} IS NULL AND ${t.priceKop} = 0)
  `),
]);

export const statusEvents = pgTable("status_events", {
  id: id(),
  orderId: text("order_id").notNull().references(() => orders.id),
  status: status(),
  at: instant("at").defaultNow(),
}, (t) => [
  uniqueIndex("status_events_once").on(t.orderId, t.status),
  index("status_events_history_idx").on(t.orderId, t.at),
  check("status_events_status", sql`${t.status} IN ('confirmed', 'in_transit', 'delivered', 'cancelled')`),
]);

export const rateLimits = pgTable("rate_limits", {
  keyHash: text("key_hash").primaryKey(),
  hits: integer("hits").notNull(),
  expiresAt: instant("expires_at"),
}, (t) => [
  index("rate_limits_expiry_idx").on(t.expiresAt),
  check("rate_limits_hits", sql`${t.hits} > 0`),
]);
