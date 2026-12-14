import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export function connect(url: string) {
  const target = new URL(url);
  const ca = process.env.COB_DATABASE_CA_PEM_B64;
  const isSupabase = target.hostname.endsWith(".pooler.supabase.com")
    || /^db[.][a-z0-9]+[.]supabase[.]co$/u.test(target.hostname);
  const trustedCa = ca && isSupabase ? Buffer.from(ca, "base64").toString("utf8") : undefined;
  // pg overwrites the explicit ssl options when sslmode is left in the URI.
  if (trustedCa) {
    for (const param of ["sslmode", "sslrootcert", "sslcert", "sslkey", "ssl"]) target.searchParams.delete(param);
  }
  const pool = new Pool({
    connectionString: trustedCa ? target.href : url,
    ...(trustedCa ? { ssl: { ca: trustedCa, rejectUnauthorized: true } } : {}),
    max: 8,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 15000,
    allowExitOnIdle: true,
  });
  pool.on("error", () => console.error("Прервано соединение с PostgreSQL."));
  return drizzle(pool, { schema });
}

export type Db = ReturnType<typeof connect>;
export type Transaction = Parameters<Parameters<Db["transaction"]>[0]>[0];
