import { expect, test, vi } from "vitest";
import { connectionUrl, profileDir } from "../../scripts/profile";

test("непустой APP_SLOT не даёт доступ к основной базе даже под именем default", () => {
  try {
    vi.stubEnv("APP_SLOT", "");
    const primary = profileDir();
    vi.stubEnv("APP_SLOT", "default");
    expect(profileDir).toThrow("APP_SLOT");
    expect(() => connectionUrl(false, true)).toThrow("APP_SLOT");
    vi.stubEnv("APP_SLOT", "orders");
    const orders = profileDir();
    expect(orders).not.toBe(primary);
    vi.stubEnv("APP_SLOT", "orders-2");
    expect(profileDir()).not.toBe(orders);
    expect(profileDir()).not.toBe(primary);
    expect(() => connectionUrl(true, true)).toThrow("APP_SLOT");
  } finally {
    vi.unstubAllEnvs();
  }
});
