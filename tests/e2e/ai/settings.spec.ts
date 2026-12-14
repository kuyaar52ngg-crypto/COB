import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { hashPassword } from "../../../src/lib/password";
import { temporaryDb } from "../dispatcher/fixtures";

test("администратор выбирает провайдера; без серверного ключа запросы к моделям запрещены", async ({ page, baseURL }) => {
  await page.goto("/admin/ai");
  await expect(page).toHaveURL(/\/login/);
  const login = "ai-" + randomUUID();
  const password = randomUUID();
  const db = temporaryDb();
  try {
    await db.$client.query("INSERT INTO users(id, role, name, login, password_hash) VALUES ($1, 'admin', 'Проверка', $1, $2)",
      [login, await hashPassword(password)]);
    const { csrfToken } = await (await page.request.get("/api/auth/csrf")).json();
    await page.request.post("/api/auth/callback/credentials", {
      headers: { origin: baseURL!, "X-Auth-Return-Redirect": "1" }, form: { login, password, csrfToken },
    });
    await page.goto("/admin/ai");
    await expect(page.getByRole("heading", { name: "Настройки ИИ" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "ИИ выключен" })).toBeVisible();
    const provider = page.getByRole("combobox", { name: "Провайдер" });
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 850 });
      for (const value of ["openai", "openrouter"]) {
        await provider.selectOption(value);
        await expect(page.getByText(value.toUpperCase() + "_API_KEY")).toBeVisible();
        await expect(page.getByRole("button", { name: "Загрузить модели" })).toBeDisabled();
        await expect(page.getByRole("button", { name: "Сохранить выбор" })).toBeDisabled();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      }
    }
  } finally {
    await db.$client.query("DELETE FROM users WHERE id = $1", [login]);
    await db.$client.end();
  }
});
