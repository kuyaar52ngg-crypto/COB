import "server-only";
import { createHash, createHmac } from "node:crypto";

export function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

// Подтверждение возвращает лишь вторую часть ссылки. Даже если клиент выбрал
// слабый секрет, угадать ссылку без серверной подписи не получится.
export function createProof(ownerId: string, key: string, nonce: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("Не настроен секрет приложения.");
  return createHmac("sha256", secret).update(JSON.stringify(["tracking:v1", ownerId, key, nonce])).digest("hex");
}

// Версия для сравнения двух открытых карточек, не секрет доступа и не его хэш.
export function linkVersion(id: string, hash: string | null) {
  return tokenHash(JSON.stringify(["revision", id, hash]));
}
