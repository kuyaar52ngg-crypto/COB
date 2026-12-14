import "server-only";
import { createHash, createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb, rateLimits } from "@/db";

// Один запрос к БД и один счётчик на ключ для всех процессов приложения.
// Даже отказ в оформлении или откат заказа не откатывают учёт попытки.
export async function checkRateLimit(
  scope: string, identifier: string, limit: number, windowMs: number,
): Promise<boolean> {
  if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(windowMs) || windowMs < 1) {
    throw new RangeError("Неверные параметры ограничения частоты.");
  }
  const secret = process.env.AUTH_SECRET;
  const hash = secret ? createHmac("sha256", secret) : createHash("sha256");
  const key = hash.update(JSON.stringify([scope, identifier])).digest("hex");
  const result = await getDb().execute(sql`
    WITH expired AS (
      DELETE FROM ${rateLimits} WHERE key_hash IN (
        SELECT key_hash FROM ${rateLimits}
        WHERE expires_at <= statement_timestamp() AND key_hash <> ${key}
        ORDER BY expires_at LIMIT 16 FOR UPDATE SKIP LOCKED
      )
    )
    INSERT INTO ${rateLimits} AS counter (key_hash, hits, expires_at)
    VALUES (${key}, 1, statement_timestamp() + ${windowMs} * interval '1 millisecond')
    ON CONFLICT (key_hash) DO UPDATE SET
      hits = CASE WHEN counter.expires_at <= statement_timestamp() THEN 1 ELSE counter.hits + 1 END,
      expires_at = CASE WHEN counter.expires_at <= statement_timestamp()
                        THEN excluded.expires_at ELSE counter.expires_at END
    WHERE counter.expires_at <= statement_timestamp() OR counter.hits < ${limit}
    RETURNING hits
  `);
  return result.rowCount === 1;
}
