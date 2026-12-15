import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

// Подтверждение возвращает лишь вторую часть ссылки. Даже если клиент выбрал
// слабый секрет, угадать ссылку без серверной подписи не получится.
export function createProof(ownerId: string, key: string, nonce: string) {
  return sign(["tracking:v1", ownerId, key, nonce]);
}

// Версия для сравнения двух открытых карточек, не секрет доступа и не его хэш.
export function linkVersion(id: string, hash: string | null) {
  return tokenHash(JSON.stringify(["revision", id, hash]));
}

function sign(parts: string[]) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("Не настроен секрет приложения.");
  return createHmac("sha256", secret).update(JSON.stringify(parts)).digest("hex");
}

// Выдаём отдельный доступ только для чтения статуса. Повторное копирование
// не меняет текущую ссылку. Замена диспетчером отменяет и этот доступ.
function ownerSignature(id: string, ownerId: string, hash: string | null) {
  return sign(["tracking:read-only:cob2", id, ownerId, linkVersion(id, hash)]);
}

export function createOwnerLinkToken(id: string, ownerId: string, hash: string | null) {
  return "cob2." + id + "." + ownerSignature(id, ownerId, hash);
}

export function verifyOwnerLinkSignature(signature: string, id: string, ownerId: string, hash: string | null) {
  const supplied = Buffer.from(signature, "hex");
  const expected = Buffer.from(ownerSignature(id, ownerId, hash), "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
