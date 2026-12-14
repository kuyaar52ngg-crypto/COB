import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { rm } from "node:fs/promises";
import { connect } from "../src/db/client";
import { migrateDatabase } from "../src/db/migrate";
import { seedDatabase } from "../src/db/seed";
import { freePort, temporaryPostgres } from "./postgres";

async function run() {
  const slot = `e2e-${randomBytes(6).toString("hex")}`;
  const port = await freePort();
  const cluster = await temporaryPostgres();
  const db = connect(cluster.url);

  // Наследуем только переменные для запуска Chromium и Node.
  const { HOME, PATH, LANG, TZ, TMPDIR, CI, PLAYWRIGHT_BROWSERS_PATH } = process.env;
  const env = {
    HOME, PATH, LANG, TZ, TMPDIR, CI, PLAYWRIGHT_BROWSERS_PATH,
    NODE_ENV: "test" as const,
    DATABASE_URL: cluster.url,
    DIRECT_URL: cluster.url,
    DATABASE_URL_UNPOOLED: cluster.url,
    AUTH_SECRET: randomBytes(32).toString("hex"),
    DISPATCHER_LOGIN: "dispatcher",
    DISPATCHER_PASSWORD: randomBytes(24).toString("hex"),
    NEXT_TELEMETRY_DISABLED: "1",
    APP_SLOT: slot,
    ROUTE_BROWSER_TEST: String(port),
    ASSISTANT_PROVIDER: "local",
    OPENROUTER_API_KEY: "",
    VERCEL_OIDC_TOKEN: "",
    AI_GATEWAY_API_KEY: "",
  };
  try {
    Object.assign(process.env, env);
    await migrateDatabase(db);
    await seedDatabase(db);
    const child = spawn("playwright", ["test", ...process.argv.slice(2)], { env, stdio: "inherit" });
    const [code] = await once(child, "exit");
    process.exitCode = code ?? 1;
  } finally {
    await db.$client.end();
    await cluster.stop();
    await rm(`.next-${slot}`, { recursive: true, force: true });
    await rm(`.local/slots/${slot}.json`, { force: true });
  }
}

run().catch(() => {
  console.error("Не удалось подготовить или завершить локальную браузерную проверку.");
  process.exitCode = 1;
});
