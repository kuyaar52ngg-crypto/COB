import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export function appSlot() {
  const slot = process.env.APP_SLOT || "";
  if (slot === "default" || (slot && !/^[a-z0-9][a-z0-9-]{0,39}$/.test(slot))) {
    throw new Error("Недопустимое имя APP_SLOT.");
  }
  return slot;
}

export function profileDir() {
  return resolve(".local", "postgres", appSlot() || "default");
}

export function localUrl(directory = profileDir()) {
  const file = resolve(directory, "connection");
  if (!existsSync(file)) return undefined;
  const value = readFileSync(file, "utf8").trim();
  // Профиль местного сервера не может подменить хост, параметры или базу.
  if (!/^postgresql:\/\/northern:[a-f0-9]{64}@127\.0\.0\.1:\d{4,5}\/(route|test)_[a-f0-9]{16}$/.test(value)) {
    throw new Error("Неверный профиль локальной базы.");
  }
  return value;
}

function isLocal(url: string) {
  const target = new URL(url);
  return ["postgres:", "postgresql:"].includes(target.protocol)
    && ["127.0.0.1", "localhost", "[::1]"].includes(target.hostname)
    && !target.searchParams.has("host") && !target.searchParams.has("hostaddr");
}

export function connectionUrl(remote: boolean, direct = false) {
  const slot = appSlot();
  if (slot && remote) throw new Error("Снимите APP_SLOT перед обращением к внешней БД.");
  const { DATABASE_URL, DATABASE_URL_UNPOOLED, DIRECT_URL } = process.env;
  if (remote) {
    const url = direct ? process.env.COB_DATABASE_ADMIN_URL
      || (process.env.VERCEL === "1" ? undefined : DIRECT_URL || DATABASE_URL_UNPOOLED || DATABASE_URL)
      : process.env.COB_DATABASE_URL || (process.env.VERCEL === "1" ? undefined : DATABASE_URL);
    if (!url) throw new Error("Не задан адрес внешней PostgreSQL.");
    return url;
  }
  if (!slot) {
    const configured = direct ? DIRECT_URL || DATABASE_URL_UNPOOLED || DATABASE_URL : DATABASE_URL;
    if (configured && isLocal(configured)) return configured;
    if (DATABASE_URL && isLocal(DATABASE_URL)) return DATABASE_URL;
  }
  return localUrl();
}
