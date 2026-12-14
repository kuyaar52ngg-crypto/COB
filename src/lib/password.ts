import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

export const normalizeLogin = (login: string) => login.trim().toLowerCase();

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 ** 2 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string) {
  if (!password.trim()) throw new Error("Не задан пароль диспетчера.");
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return ["scrypt-v1", salt.toString("hex"), key.toString("hex")].join("$");
}

export async function verifyPassword(password: string, hash: string) {
  const match = /^scrypt-v1\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(hash);
  // Вычисляем и для неизвестного логина, когда вызывающий передаёт пустой хэш.
  const key = await derive(password, match ? Buffer.from(match[1], "hex") : Buffer.alloc(16));
  return Boolean(match && timingSafeEqual(key, Buffer.from(match[2], "hex")));
}
