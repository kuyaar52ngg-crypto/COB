import { config } from "dotenv";
import { connect } from "../src/db/client";
import { users } from "../src/db/schema";
import { hashPassword, normalizeLogin } from "../src/lib/password";
import { connectionUrl } from "./profile";

config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const flags = process.argv.slice(2);
  const remote = flags.length === 1 && flags[0] === "--remote";
  if (flags.length && !remote) throw new Error();
  const login = normalizeLogin(process.env.COB_ADMIN_LOGIN ?? "");
  const password = process.env.COB_ADMIN_PASSWORD;
  if (!login || login.length > 128 || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(login)
    || !password || password.trim().length < 16 || password.length > 1024) {
    console.error("Нужны COB_ADMIN_LOGIN и COB_ADMIN_PASSWORD (16–1024 символа).");
    process.exitCode = 1;
    return;
  }
  if (remote && !process.env.COB_DATABASE_ADMIN_URL) {
    console.error("Для --remote нужен явный COB_DATABASE_ADMIN_URL.");
    process.exitCode = 1;
    return;
  }
  const url = connectionUrl(remote, true);
  if (!url) throw new Error();
  const db = connect(url);
  try {
    // Не меняем права и пароль существующего аккаунта при совпадении логинов.
    const [created] = await db.insert(users).values({
      login, role: "admin", name: "Администратор", passwordHash: await hashPassword(password),
    }).onConflictDoNothing({ target: users.login }).returning({ id: users.id });
    if (!created) {
      console.error("Логин занят. Существующий аккаунт не изменён.");
      process.exitCode = 1;
      return;
    }
    console.log("Администратор создан. Войдите через /login.");
  } finally {
    await db.$client.end();
  }
}

main().catch(() => {
  console.error("Администратор не создан. Проверьте параметры запуска, доступ к базе и миграции.");
  process.exitCode = 1;
});
