import { sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { getDb, rateLimits } from "@/db";
import { checkRateLimit } from "@/server/limits";

test("один счётчик на параллельные запросы, отдельные области и новое окно", async () => {
  const attempts = await Promise.all(Array.from({ length: 12 }, () =>
    checkRateLimit("login", "test@example.invalid", 3, 60000),
  ));
  expect(attempts.filter(Boolean)).toHaveLength(3);
  const [counter] = await getDb().select().from(rateLimits);
  expect(counter.keyHash).toMatch(/^[a-f0-9]{64}$/);
  expect(counter.hits).toBe(3);
  expect(await checkRateLimit("quote", "test@example.invalid", 3, 60000)).toBe(true);
  expect(await checkRateLimit("login", "other@example.invalid", 3, 60000)).toBe(true);
  await getDb().update(rateLimits).set({ expiresAt: sql`now() - interval '1 second'` });
  expect(await checkRateLimit("login", "test@example.invalid", 3, 60000)).toBe(true);
});
