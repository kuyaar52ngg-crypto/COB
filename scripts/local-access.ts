import { randomBytes } from "node:crypto";
import {
  closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const access = z.object({
  DISPATCHER_LOGIN: z.string().regex(/^demo-[a-f0-9]{12}$/),
  DISPATCHER_PASSWORD: z.string().regex(/^[a-f0-9]{32}$/),
  AUTH_SECRET: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();

export function localAccess(directory = ".local") {
  const invalid = new Error("Проверьте владельца, права и формат .local/dispatcher.json.");
  const uid = process.getuid?.();
  if (uid === undefined || !constants.O_NOFOLLOW) throw invalid;
  try {
    mkdirSync(directory, { mode: 0o700 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  const dir = lstatSync(directory);
  if (!dir.isDirectory() || dir.uid !== uid || (dir.mode & 0o777) !== 0o700) throw invalid;
  const path = join(directory, "dispatcher.json");
  let fd: number;
  let fresh = false;
  try {
    fd = openSync(path, constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW | constants.O_WRONLY, 0o600);
    fresh = true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  }
  try {
    const file = fstatSync(fd);
    if (!file.isFile() || file.uid !== uid || file.nlink !== 1 ||
        (file.mode & 0o777) !== 0o600 || file.size > 1024) throw invalid;
    if (fresh) {
      const result = {
        DISPATCHER_LOGIN: "demo-" + randomBytes(6).toString("hex"),
        DISPATCHER_PASSWORD: randomBytes(16).toString("hex"),
        AUTH_SECRET: randomBytes(32).toString("hex"),
      };
      writeFileSync(fd, JSON.stringify(result, null, 2) + "\n");
      return result;
    }
    return access.parse(JSON.parse(readFileSync(fd, "utf8")));
  } catch {
    throw invalid;
  } finally {
    closeSync(fd);
  }
}
