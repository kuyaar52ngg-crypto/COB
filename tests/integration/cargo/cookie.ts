import { vi } from "vitest";

// В Vitest нет HTTP-контекста Next. Одна карта соответствует одному браузеру.
export const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (key: string) => ({ value: jar.get(key) }),
    set: (key: string, value: string) => jar.set(key, value),
  }),
}));
