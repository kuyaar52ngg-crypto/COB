import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import type { profileSchema, registrationSchema } from "@/components/account/validation";
import { directions, flights, getDb, orderItems, orders, users } from "@/db";
import type { Result } from "@/lib/contracts";
import { hashPassword, verifyPassword } from "@/lib/password";
import { checkRateLimit } from "./limits";
import { orderTariffs } from "./pricing/schema";

const duplicate = { ok: false, error: { code: "CONFLICT", message: "Эта почта уже занята." } } as const;
const limited = { ok: false, error: { code: "RATE_LIMIT", message: "Слишком много попыток. Повторите через 5 минут." } } as const;

export async function registerCustomer({ email, name, password }: z.infer<typeof registrationSchema>): Promise<Result<null>> {
  if (!await checkRateLimit("signup", "total", 60, 60_000)
    || !await checkRateLimit("signup-email", email, 5, 300_000)) return limited;
  const [created] = await getDb().insert(users).values({
    login: email, name, passwordHash: await hashPassword(password), role: "customer",
  }).onConflictDoNothing({ target: users.login }).returning({ id: users.id });
  return created ? { ok: true, data: null } : duplicate;
}

export async function updateProfile({ name, email, password }: z.infer<typeof profileSchema>, id: string): Promise<Result<null>> {
  if (!await checkRateLimit("profile", id, 8, 300_000)) return limited;
  const where = and(eq(users.id, id), eq(users.role, "customer"), eq(users.active, true));
  try {
    return await getDb().transaction<Result<null>>(async tx => {
      const [account] = await tx.select().from(users).where(where).for("update");
      if (!account) return { ok: false, error: { code: "UNAUTHORIZED", message: "Войдите заново." } };
      if (email !== account.login && (!password || !await verifyPassword(password, account.passwordHash))) {
        return { ok: false, error: { code: "VALIDATION", message: "Для смены почты введите текущий пароль." } };
      }
      await tx.update(users).set({ name, login: email }).where(where);
      return { ok: true, data: null };
    });
  } catch (error) {
    const cause = error instanceof Error ? error.cause : null;
    if (cause && typeof cause === "object" && "code" in cause && cause.code === "23505") return duplicate;
    throw error;
  }
}

export function ownedOrders(ownerId: string) {
  return eq(orders.ownerId, ownerId);
}

export async function myOrders(ownerId: string) {
  const rows = await getDb().select({
    id: orders.id, status: orders.status, number: orders.number, departureAt: flights.departureAt,
    beforeDeparture: sql<boolean>`${flights.departureAt} > statement_timestamp()`,
    destination: { name: directions.name, lat: directions.lat, lng: directions.lng },
    tariff: {
      distanceKm: orderTariffs.distanceKm, consumptionCentiL: orderTariffs.consumptionCentiL,
      fuelPriceKop: orderTariffs.fuelPriceKop, fuelKop: orderTariffs.fuelKop,
    },
    goodsKop: orders.goodsKop, byWeightKop: orders.byWeightKop, byVolumeKop: orders.byVolumeKop,
    shippingKop: orders.shippingKop, totalKop: orders.totalKop, weightG: orders.weightG, volumeCm3: orders.volumeCm3,
    item: { name: orderItems.name, quantity: orderItems.quantity, unit: orderItems.unit, price: orderItems.priceKop },
  }).from(orders).innerJoin(flights, eq(flights.id, orders.flightId))
    .innerJoin(directions, eq(directions.id, flights.directionId))
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .leftJoin(orderTariffs, eq(orderTariffs.orderId, orders.id))
    .where(ownedOrders(ownerId)).orderBy(desc(orders.createdAt), orders.id, orderItems.name);
  return Array.from(Map.groupBy(rows, row => row.id).values(), group => {
    const { item, ...order } = group[0];
    return { ...order, items: [item, ...group.slice(1).map(row => row.item)] };
  });
}
