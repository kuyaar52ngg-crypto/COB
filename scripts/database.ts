import { config } from "dotenv";
import { connect } from "../src/db/client";
import { migrateDatabase } from "../src/db/migrate";
import { seedDatabase } from "../src/db/seed";
import { connectionUrl } from "./profile";

config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const command = process.argv[2];
  const remote = process.argv.slice(3).includes("--remote");
  const url = connectionUrl(remote, !remote || command !== "seed");
  if (!url) {
    console.error("Запустите pnpm db:local или задайте локальный DATABASE_URL. Для внешней БД нужен --remote.");
    process.exitCode = 1;
    return;
  }
  if (command === "seed" && (!process.env.DISPATCHER_LOGIN?.trim() || !process.env.DISPATCHER_PASSWORD?.trim())) {
    console.error("Задайте DISPATCHER_LOGIN и DISPATCHER_PASSWORD в окружении.");
    process.exitCode = 1;
    return;
  }
  const db = connect(url);
  try {
    if (command === "migrate") {
      await migrateDatabase(db);
      console.log("Миграции применены.");
    } else if (command === "seed") {
      await seedDatabase(db);
      console.log("Учебные данные и учётная запись подготовлены.");
    } else {
      throw new Error("Неизвестная команда.");
    }
  } finally {
    await db.$client.end();
  }
}

main().catch(() => {
  console.error("Операция отклонена. Проверьте доступ к PostgreSQL и наличие миграций.");
  process.exitCode = 1;
});
