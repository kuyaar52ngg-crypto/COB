import { randomBytes } from "node:crypto";
import { afterAll } from "vitest";
import { closeDb, getDb } from "@/db";
import { migrateDatabase } from "@/db/migrate";
import { seedDatabase } from "@/db/seed";
import { temporaryPostgres } from "../../scripts/postgres";

const cluster = await temporaryPostgres();
process.env.DATABASE_URL = cluster.url;
process.env.DIRECT_URL = cluster.url;
process.env.DATABASE_URL_UNPOOLED = cluster.url;
process.env.AUTH_SECRET = randomBytes(32).toString("hex");
process.env.DISPATCHER_LOGIN = "dispatcher";
process.env.DISPATCHER_PASSWORD = randomBytes(24).toString("hex");

async function cleanup() {
  await closeDb();
  await cluster.stop();
}

try {
  await migrateDatabase(getDb());
  await seedDatabase(getDb());
} catch (error) {
  await cleanup();
  throw error;
}
afterAll(cleanup);
