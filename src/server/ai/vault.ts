import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import type { Provider } from "./provider";
import { aiProviderCredentials } from "./schema";

// Provider tokens are bounded and cannot introduce whitespace or header delimiters.
export const credentialInput = z.string().trim().min(16).max(512).regex(/^[a-zA-Z0-9_.~-]+$/);
const version = "v1";
const tagLength = 16;
const nonceLength = 12;
const envelope = /^v1\.([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{22,683})$/;
const salt = "cob:sealed-ai-provider";
const context = "cob:ai-provider:aes-256-gcm:v1";

export class VaultUnavailable extends Error {
  constructor() {
    super("Хранилище ключей недоступно.");
  }
}

function encryptionKey() {
  const secret = process.env.AUTH_SECRET;
  if (typeof secret !== "string" || Buffer.byteLength(secret.trim()) < 32) throw new VaultUnavailable();
  return Buffer.from(hkdfSync("sha256", secret, salt, context, 32));
}

function associatedData(provider: Provider) {
  return Buffer.from(context + ":" + provider, "utf8");
}

export function sealCredential(provider: Provider, input: string) {
  const token = credentialInput.safeParse(input);
  if (!token.success) throw new VaultUnavailable();
  const key = encryptionKey();
  try {
    const nonce = randomBytes(nonceLength);
    const cipher = createCipheriv("aes-256-gcm", key, nonce, { authTagLength: tagLength });
    cipher.setAAD(associatedData(provider));
    const encrypted = Buffer.concat([cipher.update(token.data, "utf8"), cipher.final()]);
    return [version, nonce.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".");
  } finally {
    key.fill(0);
  }
}

export function unsealCredential(provider: Provider, sealed: string | null | undefined): string | null {
  const parts = sealed?.match(envelope);
  if (!parts) return null;
  try {
    const buffers = parts.slice(1).map(part => Buffer.from(part, "base64url"));
    if (buffers.some((bytes, i) => bytes.toString("base64url") !== parts[i + 1])) return null;
    const [nonce, tag, encrypted] = buffers;
    const key = encryptionKey();
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, nonce, { authTagLength: tagLength });
      decipher.setAAD(associatedData(provider));
      decipher.setAuthTag(tag);
      const token = credentialInput.safeParse(Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8"));
      return token.success ? token.data : null;
    } finally {
      key.fill(0);
    }
  } catch {
    return null;
  }
}

export async function getProviderCredential(provider: Provider) {
  const [row] = await getDb().select({ sealed: aiProviderCredentials.sealed })
    .from(aiProviderCredentials).where(eq(aiProviderCredentials.provider, provider));
  return unsealCredential(provider, row?.sealed);
}

export async function getCredentialStatus(): Promise<Record<Provider, boolean>> {
  const rows = await getDb().select().from(aiProviderCredentials);
  const result = { openrouter: false, openai: false };
  for (const { provider, sealed } of rows) {
    if (provider === "openrouter" || provider === "openai") result[provider] = unsealCredential(provider, sealed) !== null;
  }
  return result;
}
