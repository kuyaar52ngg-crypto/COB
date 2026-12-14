import { config } from "dotenv";
import { startLocal, stopLocal } from "./postgres";

config({ path: [".env.local", ".env"], quiet: true });

try {
  if (process.argv[2] === "start") {
    const { host } = new URL(await startLocal());
    console.log(`PostgreSQL готова на ${host}. Профиль сохранён в .local/postgres.`);
  } else if (process.argv[2] === "stop") {
    await stopLocal();
    console.log("Локальная PostgreSQL остановлена. Данные сохранены.");
  } else {
    throw new Error("Неизвестная команда.");
  }
} catch {
  console.error("Проверьте права каталога .local/postgres, свободный порт и установленный пакет embedded-postgres.");
  process.exitCode = 1;
}
