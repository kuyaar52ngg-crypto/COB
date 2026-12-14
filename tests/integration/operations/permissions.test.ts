import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { expect, test } from "vitest";
import { temporaryPostgres } from "../../../scripts/postgres";
import { connect } from "../../../src/db/client";
import { migrateDatabase } from "../../../src/db/migrate";

test("дополнительная миграция поверх действующей схемы не раскрывает настройки через Data API", async () => {
  const cluster = await temporaryPostgres();
  const db = connect(cluster.url);
  const dir = await mkdtemp(join(tmpdir(), "cob-baseline-"));
  try {
    await mkdir(join(dir, "meta"));
    const journal = JSON.parse(await readFile("drizzle/meta/_journal.json", "utf8"));
    journal.entries = journal.entries.slice(0, 2);
    await writeFile(join(dir, "meta", "_journal.json"), JSON.stringify(journal));
    for (const { tag } of journal.entries) await cp(`drizzle/${tag}.sql`, join(dir, `${tag}.sql`));
    for (const role of ["anon", "authenticated", "cob_runtime"]) {
      await db.$client.query(`CREATE ROLE ${role} NOLOGIN`);
    }
    await migrate(db, { migrationsFolder: dir });
    const user = ["Ранее созданный клиент", "customer-test@example.invalid"];
    await db.$client.query("INSERT INTO users (id, login, role, name, password_hash) VALUES ('legacy', $2, 'customer', $1, 'fixture-not-a-login')", user);
    await migrateDatabase(db);
    const existing = await db.$client.query("SELECT name,login FROM users WHERE id = 'legacy'");
    expect(Object.values(existing.rows[0])).toEqual(user);
    for (const table of ["ai_settings", "delivery_tariffs", "order_tariffs"]) {
      const { rows: [p] } = await db.$client.query(`
        SELECT relrowsecurity AS rls,
          has_table_privilege('anon', $1, 'SELECT,INSERT,UPDATE,DELETE') AS anon,
          has_any_column_privilege('anon', $1, 'SELECT,INSERT,UPDATE') AS anon_columns,
          has_table_privilege('authenticated', $1, 'SELECT,INSERT,UPDATE,DELETE') AS guest,
          has_any_column_privilege('authenticated', $1, 'SELECT,INSERT,UPDATE') AS guest_columns,
          has_table_privilege('cob_runtime', $1, 'SELECT') AS runtime,
          has_table_privilege('cob_runtime', $1, 'DELETE') AS runtime_delete
        FROM pg_class WHERE oid = $1::text::regclass`, ["public." + table]);
      expect(p, table).toEqual({ rls: true, anon: false, anon_columns: false, guest: false,
        guest_columns: false, runtime: true, runtime_delete: false });
    }
  } finally {
    await db.$client.end();
    await cluster.stop();
    await rm(dir, { recursive: true, force: true });
  }
}, 60_000);
