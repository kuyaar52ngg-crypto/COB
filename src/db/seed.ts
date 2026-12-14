import { createHash, randomUUID } from "node:crypto";
import { asc, eq, sql } from "drizzle-orm";
import { addDays, CAPACITY_CM3, CAPACITY_G, departureAt, weekStart, yakutskDate } from "../lib/format";
import { hashPassword, normalizeLogin, verifyPassword } from "../lib/password";
import type { Db, Transaction } from "./client";
import { CHOKURDAKH_ID, initialDirections } from "./directions";
import { initialProducts } from "./products";
import { directions, flights, orderItems, orders, products, statusEvents, users } from "./schema";

// Два настоящих резерва первого рейса А. Суммы контрольного примера заданы в копейках.
const initialOrders = [
  {
    cargo: "Учебники", weightG: 2_000_000, volumeCm3: 8_000_000,
    byWeightKop: 20_000_000, byVolumeKop: 20_000_000, shippingKop: 20_000_000,
  },
  {
    cargo: "Мебель для школы", weightG: 1_900_000, volumeCm3: 7_850_000,
    byWeightKop: 19_000_000, byVolumeKop: 19_625_000, shippingKop: 19_625_000,
  },
];

async function loadFlight(tx: Transaction, flightId: string, loads = initialOrders, createdAt = new Date()) {
  let remainingG = CAPACITY_G;
  let remainingCm3 = CAPACITY_CM3;
  for (const [index, { cargo, ...totals }] of loads.entries()) {
    const key = randomUUID();
    const [order] = await tx.insert(orders).values({
      flightId, createdAt, demo: true, key, ...totals, goodsKop: 0, totalKop: totals.shippingKop,
      fingerprint: createHash("sha256").update(key).digest("hex"),
      number: `УЧ-${key.slice(0, 8).toUpperCase()}`,
      name: `Учебный заказчик ${index + 1}`,
      contactKind: "email", contact: `demo${index + 1}@example.invalid`,
    }).returning({ id: orders.id });
    await tx.insert(orderItems).values({
      orderId: order.id, kind: "custom", quantity: 1, name: cargo,
      priceKop: 0, weightG: totals.weightG, volumeCm3: totals.volumeCm3,
      unit: "упаковка", inside: 1, insideUnit: "упаковка",
    });
    await tx.insert(statusEvents).values({ orderId: order.id, status: "confirmed", at: createdAt });
    remainingG -= totals.weightG;
    remainingCm3 -= totals.volumeCm3;
  }
  await tx.update(flights).set({ remainingG, remainingCm3 }).where(eq(flights.id, flightId));
}

async function seedFlights(tx: Transaction) {
  const now = new Date();
  const tomorrow = addDays(yakutskDate(now), 1);
  const existing = await tx.select().from(flights).orderBy(asc(flights.departureAt));
  const schedule: (typeof flights.$inferInsert)[] = [];
  let firstFlightId: string | undefined;
  for (const { id: directionId } of initialDirections) {
    const route = existing.filter(f => f.directionId === directionId);
    const future = route.filter(f => f.departureAt > now);
    const last = future.at(-1);
    let date = last ? addDays(last.localDate, 7) : tomorrow;
    for (let i = future.length; i < 2; i++) {
      if (route.some(f => f.weekStart === weekStart(date))) date = addDays(date, 7);
      const id = randomUUID();
      if (directionId === CHOKURDAKH_ID && i === 0) firstFlightId = id;
      schedule.push({
        id, directionId, departureAt: departureAt(date, "10:00"),
        localDate: date, weekStart: weekStart(date),
      });
      date = addDays(date, 7);
    }
  }
  if (schedule.length) await tx.insert(flights).values(schedule);
  if (firstFlightId) await loadFlight(tx, firstFlightId);
}

export type Rehearsal = "a" | "b" | "b3";

// Только для изолированного показа. Не меняем занятую загрузку при повторе.
export async function prepareRehearsal(tx: Transaction, variant: Rehearsal, directionId = CHOKURDAKH_ID) {
  const route = await tx.select().from(flights).where(eq(flights.directionId, directionId))
    .orderBy(asc(flights.departureAt)).for("update");
  const now = new Date();
  const [first, second, third] = route.filter(f => f.departureAt > now);
  const addFlight = async (days: number) => {
    const localDate = addDays(first.localDate, days);
    const [added] = await tx.insert(flights).values({
      directionId, localDate, weekStart: weekStart(localDate), departureAt: departureAt(localDate, "10:00"),
    }).onConflictDoNothing().returning();
    return added;
  };
  const past = await addFlight(-7);
  if (past) {
    await loadFlight(tx, past.id, initialOrders.slice(0, 1), new Date(past.departureAt.getTime() - 86400000));
  }
  if (first.remainingG === CAPACITY_G && first.remainingCm3 === CAPACITY_CM3) await loadFlight(tx, first.id);
  if (variant !== "a" && second.remainingG === CAPACITY_G && second.remainingCm3 === CAPACITY_CM3) {
    await loadFlight(tx, second.id, [{
      cargo: "Школьное оборудование", weightG: 3900000, volumeCm3: 15700000,
      byWeightKop: 39000000, byVolumeKop: 39250000, shippingKop: 39250000,
    }]);
  }
  if (variant === "b3" && !third) await addFlight(14);
}

export async function seedDatabase(db: Db, rehearsal?: Rehearsal) {
  const login = normalizeLogin(process.env.DISPATCHER_LOGIN ?? "");
  const password = process.env.DISPATCHER_PASSWORD;
  if (!login || !password?.trim()) {
    throw new Error("Задайте DISPATCHER_LOGIN и DISPATCHER_PASSWORD.");
  }
  await db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('initial-data'))`);
    await tx.insert(products).values(initialProducts).onConflictDoNothing({ target: products.id });
    await tx.insert(directions).values(initialDirections).onConflictDoNothing({ target: directions.id });
    await seedFlights(tx);
    if (rehearsal) await prepareRehearsal(tx, rehearsal);
    const [account] = await tx.select().from(users).where(eq(users.login, login));
    if (!account) {
      await tx.insert(users).values({ login, role: "dispatcher", passwordHash: await hashPassword(password) });
    } else if (account.role !== "dispatcher") {
      throw new Error("Логин диспетчера занят другим пользователем.");
    } else if (!await verifyPassword(password, account.passwordHash)) {
      await tx.update(users).set({ passwordHash: await hashPassword(password) }).where(eq(users.id, account.id));
    }
  });
}
