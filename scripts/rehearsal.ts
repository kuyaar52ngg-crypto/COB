import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { rm } from "node:fs/promises";
import { connect } from "../src/db/client";
import { migrateDatabase } from "../src/db/migrate";
import { seedDatabase } from "../src/db/seed";
import { localAccess } from "./local-access";
import { freePort, temporaryPostgres } from "./postgres";

async function run() {
  const variant = process.argv[2];
  if (variant !== "a" && variant !== "b" && variant !== "b3") throw new Error();
  const { HOME, PATH, LANG, TZ, TMPDIR, DISPATCHER_LOGIN, DISPATCHER_PASSWORD, AUTH_SECRET } = process.env;
  if (Boolean(DISPATCHER_LOGIN) !== Boolean(DISPATCHER_PASSWORD)) {
    console.error("Задайте DISPATCHER_LOGIN и DISPATCHER_PASSWORD вместе или снимите обе переменные.");
    process.exitCode = 1;
    return;
  }
  const access = DISPATCHER_LOGIN && DISPATCHER_PASSWORD
    ? { DISPATCHER_LOGIN, DISPATCHER_PASSWORD, AUTH_SECRET: AUTH_SECRET || randomBytes(32).toString("hex") }
    : localAccess();
  Object.assign(process.env, access);
  const slot = "demo-" + randomBytes(8).toString("hex");
  const port = await freePort();
  const cluster = await temporaryPostgres();
  const db = connect(cluster.url);
  try {
    await migrateDatabase(db);
    await seedDatabase(db, variant);
    if (!DISPATCHER_LOGIN) console.log("Данные для входа сохранены в .local/dispatcher.json");
    const child = spawn("next", ["dev", "--hostname", "127.0.0.1", "--port", String(port)], {
      env: {
        HOME, PATH, LANG, TZ, TMPDIR, NODE_ENV: "development", LOCAL_REHEARSAL: "1", APP_SLOT: slot,
        DATABASE_URL: cluster.url, NEXT_TELEMETRY_DISABLED: "1", AUTH_SECRET: AUTH_SECRET || access.AUTH_SECRET,
        ASSISTANT_PROVIDER: "local", OPENROUTER_API_KEY: "", AI_GATEWAY_API_KEY: "", VERCEL_OIDC_TOKEN: "",
      },
      stdio: "inherit",
    });
    const stop = () => child.kill("SIGTERM");
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
    const [code] = await once(child, "exit");
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
    process.exitCode = code ?? 0;
  } finally {
    await db.$client.end();
    await cluster.stop();
    await rm(`.next-${slot}`, { recursive: true, force: true });
    await rm(`.local/slots/${slot}.json`, { force: true });
  }
}

run().catch(() => {
  console.error("Не удалось запустить или остановить показ. Проверьте права .local (0700), dispatcher.json (0600) и доступность PostgreSQL.");
  process.exitCode = 1;
});
