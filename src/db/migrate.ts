import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { Db } from "./client";

export const migrateDatabase = (db: Db) => migrate(db, { migrationsFolder: "./drizzle" });
