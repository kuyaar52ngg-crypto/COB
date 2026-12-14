import { existsSync } from "node:fs";
import { chromium, defineConfig } from "@playwright/test";

const port = Number(process.env.ROUTE_BROWSER_TEST);
if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  throw new Error("Запускайте браузерные тесты через pnpm test:e2e.");
}
const baseURL = `http://127.0.0.1:${port}`;
const executablePath = existsSync(chromium.executablePath())
  ? undefined
  : ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome"].find(p => existsSync(p));

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: `test-results/${process.env.APP_SLOT}`,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: {
    baseURL,
    locale: "ru-RU",
    timezoneId: "Asia/Yakutsk",
    launchOptions: { executablePath },
    trace: "off",
    screenshot: "off",
    video: "off",
  },
  webServer: {
    command: `next dev --hostname 127.0.0.1 --port ${port}`,
    env: { NODE_ENV: "development" },
    url: baseURL,
    timeout: 120_000,
    reuseExistingServer: false,
  },
});
