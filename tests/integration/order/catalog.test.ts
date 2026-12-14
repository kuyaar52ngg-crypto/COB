import { test, expect } from "vitest";
import { eq } from "drizzle-orm";
import { directions, flights, products, getDb } from "@/db";
import { CHOKURDAKH_ID } from "@/db/directions";
import { GET } from "@/app/api/catalog/route";
import type { Catalog } from "@/lib/contracts";

test("каталог ограничен доступными товарами, направлениями и открытыми будущими рейсами", async () => {
  const db = getDb();
  const [hidden] = await db.select().from(directions);
  await db.update(directions).set({ active: false }).where(eq(directions.id, hidden.id));
  await db.update(products).set({ available: false }).where(eq(products.id, "rice"));
  await db.update(flights).set({ open: false }).where(eq(flights.directionId, CHOKURDAKH_ID));
  await db.insert(flights).values({
    directionId: CHOKURDAKH_ID, departureAt: new Date("2025-01-01T01:00:00Z"),
    localDate: "2025-01-01", weekStart: "2024-12-30",
  });
  const response = await GET(new Request("http://localhost:3000/api/catalog"));
  const { data }: { data: Catalog } = await response.json();
  expect(data.products).toHaveLength(7);
  expect(data.products.some(p => p.id === "rice")).toBe(false);
  expect(data.products[0]).not.toHaveProperty("available");
  expect(data.directions).toHaveLength(33);
  expect(data.directions.some(d => d.id === hidden.id)).toBe(false);
  expect(data.flights.length).toBeGreaterThan(0);
  expect(data.flights.some(f => [hidden.id, CHOKURDAKH_ID].includes(f.directionId))).toBe(false);
  expect(Object.keys(data.flights[0]).sort()).toEqual(["departureAt", "directionId", "id", "remainingCm3", "remainingG"]);
  expect(response.headers.get("cache-control")).toContain("no-store");
});
