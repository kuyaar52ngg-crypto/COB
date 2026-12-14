import { asc, eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { directions, flights, getDb, orderItems, orders, products, statusEvents, users } from "@/db";
import { migrateDatabase } from "@/db/migrate";
import { seedDatabase } from "@/db/seed";
import { verifyPassword } from "@/lib/password";

test("повторная подготовка сохраняет полный каталог, учётную запись и фактическую загрузку А", async () => {
  const db = getDb();
  const goods = await db.select().from(products).orderBy(asc(products.position));
  expect(goods.map(p => p.id)).toEqual(["oil", "eggs", "rice", "flour", "sugar", "pasta", "milk", "tea"]);
  expect(goods.map(p => p.inside)).toEqual([12, 10, 6, 5, 10, 12, 12, 10]);
  expect(goods[0]).toMatchObject({
    name: "Масло Sunny Gold", unit: "ящик", insideUnit: "бутылка",
    priceKop: 180000, weightG: 12000, volumeCm3: 40000,
  });
  expect(goods[1]).toMatchObject({
    name: "Яйца", unit: "десяток", insideUnit: "яйцо",
    priceKop: 12000, weightG: 750, volumeCm3: 5000,
  });
  const destinations = await db.select().from(directions).where(eq(directions.active, true));
  expect(destinations).toHaveLength(34);
  expect(new Set(destinations.map(d => d.district)).size).toBe(34);
  expect(destinations.map(d => d.name)).toEqual(expect.arrayContaining(["Батагай-Алыта", "Нижний Бестях"]));
  const destination = destinations.find(d => d.name === "Чокурдах")!;
  const schedule = await db.select().from(flights).orderBy(asc(flights.departureAt));
  expect(schedule).toHaveLength(68);
  for (const direction of destinations) {
    const pair = schedule.filter(f => f.directionId === direction.id);
    expect(pair).toHaveLength(2);
    expect(pair[0].departureAt.getTime()).toBeGreaterThan(Date.now());
    expect(pair[1].departureAt.getTime() - pair[0].departureAt.getTime()).toBe(604_800_000);
  }
  const [first, second] = schedule.filter(f => f.directionId === destination.id);
  expect(first).toMatchObject({ remainingG: 100000, remainingCm3: 150000 });
  expect(second).toMatchObject({ remainingG: 4000000, remainingCm3: 16000000 });
  const initial = await db.select().from(orders);
  expect(initial.length).toBeGreaterThan(0);
  expect(initial.every(o => o.flightId === first.id && o.status === "confirmed")).toBe(true);
  expect(initial.reduce((sum, o) => sum + o.weightG, 0)).toBe(3900000);
  expect(initial.reduce((sum, o) => sum + o.volumeCm3, 0)).toBe(15850000);
  expect(await db.select().from(orderItems)).toHaveLength(initial.length);
  expect(await db.select().from(statusEvents)).toHaveLength(initial.length);
  const accounts = await db.select().from(users);
  expect(accounts.length).toBe(1);
  await migrateDatabase(db);
  expect(await verifyPassword(process.env.DISPATCHER_PASSWORD!, accounts[0].passwordHash)).toBe(true);
  expect(await verifyPassword("", accounts[0].passwordHash)).toBe(false);
  await seedDatabase(db);
  expect(await db.select().from(flights)).toHaveLength(68);
  expect(await db.select().from(orders)).toHaveLength(initial.length);
  const [same] = await db.select().from(users);
  expect(same.passwordHash === accounts[0].passwordHash).toBe(true);
});
