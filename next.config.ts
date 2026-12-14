import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_SERVER } from "next/constants";
import { appSlot, connectionUrl } from "./scripts/profile";

export default function nextConfig(phase: string): NextConfig {
  const slot = appSlot();
  const server = phase === PHASE_DEVELOPMENT_SERVER || phase === PHASE_PRODUCTION_SERVER;
  if (server && !process.env.VERCEL && !process.env.ROUTE_BROWSER_TEST && !process.env.LOCAL_REHEARSAL) {
    process.env.DATABASE_URL = connectionUrl(false) ?? "";
  }

  // Next дописывает типы маршрутов в tsconfig. Для отдельных запусков используем
  // отдельный конфиг, чтобы параллельные сборки не переписывали общий файл.
  const tsconfigPath = `.local/slots/${slot}.json`;
  if (slot && !existsSync(tsconfigPath)) {
    mkdirSync(".local/slots", { recursive: true, mode: 0o700 });
    writeFileSync(tsconfigPath, JSON.stringify({
      extends: "../../tsconfig.json",
      include: ["../../src/**/*.ts", "../../src/**/*.tsx", "../../next-env.d.ts",
        `../../.next-${slot}/types/**/*.ts`, `../../.next-${slot}/dev/types/**/*.ts`],
    }, null, 2));
  }
  return {
    poweredByHeader: false,
    devIndicators: false,
    agentRules: false,
    experimental: { agentUpgrade: false, agentFeedback: false },
    distDir: slot ? `.next-${slot}` : ".next",
    typescript: slot ? { tsconfigPath } : undefined,
    outputFileTracingExcludes: { "/*": ["./.local/**", "./.env*"] },
  };
}
