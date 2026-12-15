import { afterEach, expect, it, vi } from "vitest";
import { sealCredential, unsealCredential, VaultUnavailable } from "@/server/ai/vault";

afterEach(() => vi.unstubAllEnvs());

it("шифрует ключ с уникальным nonce, проверяет целостность и привязку к провайдеру", () => {
  vi.stubEnv("AUTH_SECRET", "test-only-example-auth-secret-with-32-bytes");
  const value = "synthetic-provider-token-never-send";
  const sealed = sealCredential("openrouter", value);
  expect(sealed).not.toContain(value);
  expect(sealCredential("openrouter", value)).not.toBe(sealed);
  expect(unsealCredential("openrouter", sealed)).toBe(value);
  expect(unsealCredential("openai", sealed)).toBeNull();
  const fields = sealed.split(".");
  fields[3] = (fields[3].startsWith("a") ? "b" : "a") + fields[3].slice(1);
  expect(unsealCredential("openrouter", fields.join("."))).toBeNull();
  expect(unsealCredential("openrouter", sealed.replace(/^v1/, "v2"))).toBeNull();
});

it("не использует повреждённые или старые записи при ротации AUTH_SECRET", () => {
  const value = "x".repeat(512);
  vi.stubEnv("AUTH_SECRET", "test-only-old-secret-at-least-32-characters");
  const sealed = sealCredential("openai", value);
  expect(unsealCredential("openai", sealed)).toBe(value);
  vi.stubEnv("AUTH_SECRET", "");
  expect(() => sealCredential("openai", value)).toThrow(VaultUnavailable);
  expect(unsealCredential("openai", sealed)).toBeNull();
  vi.stubEnv("AUTH_SECRET", "test-only-new-secret-at-least-32-characters");
  expect(unsealCredential("openai", sealed)).toBeNull();
  expect(unsealCredential("openai", sealCredential("openai", value))).toBe(value);
  expect(() => sealCredential("openai", "x".repeat(513))).toThrow(VaultUnavailable);
});
