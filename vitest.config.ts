import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/support/server-only.ts", import.meta.url)),
    },
  },
  test: {
    env: {
      DATABASE_URL: "", DATABASE_URL_UNPOOLED: "", DIRECT_URL: "", AUTH_SECRET: "",
      DISPATCHER_LOGIN: "", DISPATCHER_PASSWORD: "", ASSISTANT_PROVIDER: "local",
      OPENROUTER_API_KEY: "", AI_GATEWAY_API_KEY: "", VERCEL_OIDC_TOKEN: "",
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.ts?(x)", "src/**/*.test.ts?(x)"],
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          sequence: { groupOrder: 1 },
          include: ["tests/integration/**/*.test.ts"],
          setupFiles: ["./tests/support/integration.ts"],
          pool: "forks",
          maxWorkers: 3,
          hookTimeout: 60_000,
          testTimeout: 30_000,
        },
      },
    ],
  },
});
