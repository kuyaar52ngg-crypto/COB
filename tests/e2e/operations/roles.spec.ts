import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { hashPassword } from "../../../src/lib/password";
import { loginCustomer } from "../customer";
import { temporaryDb, resetDispatcherAttempts } from "../dispatcher/fixtures";

async function enter(page: Page, login: string, password: string, role: "dispatcher" | "admin") {
  const csrf = await page.request.get("/api/auth/csrf");
  const { csrfToken } = await csrf.json();
  await page.request.post("/api/auth/callback/credentials", {
    headers: { origin: new URL(csrf.url()).origin, "X-Auth-Return-Redirect": "1" },
    form: { login, password, csrfToken },
  });
  expect((await (await page.request.get("/api/auth/session")).json()).user?.role).toBe(role);
}

test("Права кабинетов и переходы между настройками и помощником", async ({ browser, baseURL }) => {
  const guest = await browser.newPage({ baseURL });
  const customer = await browser.newPage({ baseURL });
  const operator = await browser.newPage({ baseURL });
  const admin = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } });
  const key = randomUUID();
  const password = randomUUID();
  const login = "admin-" + key + "@example.invalid";
  const db = temporaryDb();
  try {
    await db.$client.query("INSERT INTO users (id, login, role, name, password_hash) VALUES ($1, $2, 'admin', $3, $4)",
      [key, login, "Проверка администратора", await hashPassword(password)]);
    await guest.goto("/admin/ai");
    await expect(guest).not.toHaveURL(/\/admin\/ai(?:$|\?)/);
    await loginCustomer(customer);
    await customer.goto("/staff/assistant");
    await expect(customer).not.toHaveURL(/\/staff\/assistant(?:$|\?)/);
    await enter(operator, process.env.DISPATCHER_LOGIN!, process.env.DISPATCHER_PASSWORD!, "dispatcher");
    for (const url of ["/admin", "/admin/ai", "/admin/delivery"]) {
      await operator.goto(url);
      expect(new URL(operator.url()).pathname).not.toBe(url);
    }
    await operator.goto("/staff/assistant");
    await expect(operator).toHaveURL(/\/staff\/assistant(?:$|\?)/);
    await enter(admin, login, password, "admin");
    await admin.goto("/login");
    await expect(admin).toHaveURL(/\/admin(?:$|\?)/);
    for (const url of ["/admin/ai", "/admin/delivery", "/staff/assistant"]) {
      await expect(admin.locator(`a[href="${url}"]`).first()).toBeVisible();
    }
    const list = await admin.request.get("/api/dispatcher/flights");
    expect(list.status()).toBe(200);
    for (const url of ["/admin/ai", "/admin/delivery", "/staff/assistant"]) {
      const response = await admin.goto(url);
      expect(response?.status()).toBe(200);
      expect(new URL(admin.url()).pathname).toBe(url);
      await expect(admin.locator("h1").first()).toBeVisible();
      expect(await admin.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    }
  } finally {
    await Promise.all([guest.close(), customer.close(), operator.close(), admin.close()]);
    await db.$client.query("DELETE FROM users WHERE id = $1", [key]);
    await db.$client.end();
    await resetDispatcherAttempts();
  }
});
