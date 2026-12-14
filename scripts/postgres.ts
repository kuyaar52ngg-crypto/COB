import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { Client } from "pg";
import { localUrl, profileDir } from "./profile";

const execute = promisify(execFile);
const host = "127.0.0.1";
const user = "northern";
const opts = { env: { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV, LC_ALL: "C" }, timeout: 45_000 };

// pg_ctl сохраняет сервер после выхода из CLI. При запуске от root не меняем систему.
async function binaries() {
  if (process.getuid?.() === 0) throw new Error("Запустите PostgreSQL от обычного пользователя.");
  const require = createRequire(import.meta.url);
  const fromPackage = createRequire(require.resolve("embedded-postgres"));
  const platform = process.platform === "win32" ? "windows" : process.platform;
  const bin: { initdb: string; pg_ctl: string } =
    fromPackage(`@embedded-postgres/${platform}-${process.arch}`);
  const loader = resolve(bin.initdb, "../../../scripts/hydrate-symlinks.js");
  const { hydrateSymlinks } = await import(pathToFileURL(loader).href);
  await hydrateSymlinks();
  return bin;
}

export async function freePort() {
  const server = createServer();
  await new Promise<void>((ready, reject) => server.once("error", reject).listen(0, host, ready));
  const address = server.address();
  await new Promise<void>((done) => server.close(() => done()));
  if (!address || typeof address === "string") throw new Error("Нет свободного порта.");
  return address.port;
}

async function verifyCluster(directory: string, uri: URL, startedHere = false) {
  const name = uri.pathname.slice(1);
  const data = resolve(directory, "data");
  const connection = new URL(uri);
  connection.pathname = "/postgres";
  const client = new Client({ connectionString: connection.href, connectionTimeoutMillis: 2500 });
  await client.connect();
  try {
    const { rows: [info] } = await client.query(`
      SELECT current_setting('data_directory') AS dir, current_setting('cluster_name') AS name,
             current_setting('listen_addresses') AS host, pg_backend_pid() AS backend,
             floor(extract(epoch FROM pg_postmaster_start_time()))::integer AS started
    `);
    const pidFile = await readFile(resolve(data, "postmaster.pid"), "utf8");
    const [pid, dir, started, port] = pidFile.split("\n");
    if (info.dir !== data || info.name !== name || info.host !== host
      || dir !== data || port !== uri.port || !/^[1-9]\d+$/.test(pid)
      || !/^\d+$/.test(started) || Math.abs(info.started - Number(started)) > 2) {
      throw new Error("Не удалось подтвердить принадлежность процесса.");
    }
    // Один postmaster.pid не доказывает принадлежность PID нашему серверу.
    const marker = resolve(directory, "owner");
    if (process.platform === "linux") {
      const backend = await readFile(`/proc/${info.backend}/status`, "utf8");
      if (backend.match(/^PPid:\s+(\d+)$/m)?.[1] !== pid) {
        throw new Error("Процесс PostgreSQL не соответствует соединению.");
      }
    }
    if (startedHere) {
      await writeFile(marker, pid, { mode: 0o600 });
      const found = await client.query("SELECT 1 FROM pg_database WHERE datname=$1", [name]);
      if (!found.rowCount) await client.query(`CREATE DATABASE "${name}"`);
    } else if (await readFile(marker, "utf8") !== pid) {
      throw new Error("Процесс PostgreSQL создан другим запуском.");
    }
  } finally {
    await client.end();
  }
}

async function startCluster(directory: string, kind: "test" | "route") {
  const bin = await binaries();
  await mkdir(directory, { recursive: true, mode: 0o700 });
  if (await realpath(directory) !== directory) throw new Error("Ожидался локальный каталог базы.");
  const data = resolve(directory, "data");
  const file = resolve(directory, "connection");
  const previous = localUrl(directory);
  if (previous && existsSync(resolve(data, "postmaster.pid"))) {
    await verifyCluster(directory, new URL(previous));
    return previous;
  }

  const name = `${kind}_${randomBytes(8).toString("hex")}`;
  const password = randomBytes(32).toString("hex");
  const uri = new URL(previous ?? `postgresql://${user}:${password}@${host}:${await freePort()}/${name}`);
  if (!previous) {
    const pwfile = resolve(directory, "init-password");
    await writeFile(pwfile, password, { flag: "wx", mode: 0o600 });
    try {
      await execute(bin.initdb, [
        "-D", data, "-U", user, "--auth=scram-sha-256", `--pwfile=${pwfile}`,
        "--encoding=UTF8", "--locale=C", "--locale-provider=builtin", "--builtin-locale=C.UTF-8",
      ], opts);
    } finally {
      await rm(pwfile);
    }
  }
  const flags = [
    `-p ${uri.port}`, `-h ${host}`, "-c unix_socket_directories=",
    `-c cluster_name=${uri.pathname.slice(1)}`, "-c log_min_error_statement=panic",
    "-c log_min_messages=fatal", "-c shared_buffers=16MB",
  ].join(" ");
  await execute(bin.pg_ctl, [
    "start", "-w", "-t", "30", "-D", data, "-l", resolve(directory, "postgres.log"), "-o", flags,
  ], opts);
  try {
    await verifyCluster(directory, uri, true);
    if (!previous) await writeFile(file, uri.href, { flag: "wx", mode: 0o600 });
    return uri.href;
  } catch (error) {
    await execute(bin.pg_ctl, ["stop", "-D", data, "-m", "fast", "-w"], opts);
    throw error;
  }
}

async function stopCluster(directory: string) {
  const value = localUrl(directory);
  const data = resolve(directory, "data");
  if (!value || !existsSync(resolve(data, "postmaster.pid"))) return;
  if (await realpath(directory) !== directory) throw new Error("Недопустимый каталог базы.");
  const bin = await binaries();
  await verifyCluster(directory, new URL(value));
  await execute(bin.pg_ctl, ["stop", "-D", data, "-m", "fast", "-w"], opts);
}

export const startLocal = () => startCluster(profileDir(), "route");
export const stopLocal = () => stopCluster(profileDir());

export async function temporaryPostgres() {
  const root = resolve(".local/tests");
  await mkdir(root, { recursive: true, mode: 0o700 });
  const directory = await mkdtemp(resolve(root, "postgres-"));
  const url = await startCluster(directory, "test");
  return {
    url,
    async stop() {
      await stopCluster(directory);
      await rm(directory, { recursive: true });
    },
  };
}
