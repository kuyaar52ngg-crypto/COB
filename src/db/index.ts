import "server-only";
import { connect, type Db } from "./client";

export * from "./schema";
export type { Db, Transaction } from "./client";

let active: Db | undefined;

export function getDb(): Db {
  if (active) return active;
  const url = process.env.NODE_ENV === "test" ? process.env.DATABASE_URL
    : process.env.COB_DATABASE_URL || (process.env.VERCEL === "1" ? undefined : process.env.DATABASE_URL);
  if (!url) throw new Error("Не настроено подключение к PostgreSQL.");
  if (process.env.NODE_ENV === "test"
    && !/^postgresql:\/\/northern:[a-f0-9]{64}@127\.0\.0\.1:\d{4,5}\/test_[a-f0-9]{16}$/.test(url)) {
    throw new Error("Тестам нужна изолированная PostgreSQL.");
  }
  active = connect(url);
  return active;
}

export async function closeDb() {
  const db = active;
  active = undefined;
  await db?.$client.end();
}
