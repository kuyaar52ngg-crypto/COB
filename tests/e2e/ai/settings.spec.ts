import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { hashPassword } from "../../../src/lib/password";
import { temporaryDb } from "../dispatcher/fixtures";

test("администратор добавляет, заменяет и удаляет ключ; значение не возвращается", async ({ page, baseURL }) => {
  await page.goto("/admin/ai");
  await expect(page).toHaveURL(/\/login/);
  const login = "ai-" + randomUUID();
  const password = randomUUID();
  const key = "fixture-credential-do-not-send";
  const replacement = "fixture-replacement-do-not-send";
  const db = temporaryDb();
  const { rows: oldSlots } = await db.$client.query("SELECT provider, sealed FROM ai_provider_credentials");
  const { rows: [old] } = await db.$client.query("SELECT * FROM ai_settings WHERE id = 1");
  try {
    await db.$client.query("UPDATE ai_provider_credentials SET sealed = NULL");
    await db.$client.query("UPDATE ai_settings SET provider='openrouter', enabled=false, text_model=NULL, vision_model=NULL WHERE id=1");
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
    const models = page.getByRole("button", { name: "Загрузить модели" });
    await expect(models).toBeDisabled();

    await page.setViewportSize({ width: 360, height: 850 });
    await page.getByRole("button", { name: "Добавить ключ" }).click();
    const input = page.getByLabel("Ключ OpenRouter", { exact: true });
    await expect(input).toHaveAttribute("type", "password");
    await input.fill(key);
    await page.getByRole("button", { name: "Сохранить ключ" }).click();
    await expect(page.getByText("Ключ подключён", { exact: true })).toBeVisible();
    await expect(input).toHaveCount(0);
    await expect(models).toBeEnabled();
    await expect(page.getByRole("heading", { name: "ИИ выключен" })).toBeVisible();
    await page.reload();
    await expect(page.getByText("Ключ подключён", { exact: true })).toBeVisible();
    expect(await page.content()).not.toContain(key);

    await page.getByRole("button", { name: "Заменить ключ" }).click();
    await expect(input).toHaveValue("");
    await input.fill(replacement);
    await page.getByRole("button", { name: "Сохранить ключ" }).click();
    await expect(input).toHaveCount(0);
    expect(await page.content()).not.toContain(replacement);
    await provider.selectOption("openai");
    await expect(page.getByText("Нет доступного ключа", { exact: true })).toBeVisible();
    await expect(models).toBeDisabled();
    await provider.selectOption("openrouter");
    await expect(page.getByText("Ключ подключён", { exact: true })).toBeVisible();

    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 850 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await page.getByRole("button", { name: "Удалить ключ", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Отмена" }).click();
    await expect(page.getByText("Ключ подключён", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Удалить ключ", exact: true }).click();
    await dialog.getByRole("button", { name: "Удалить из COB" }).click();
    await expect(page.getByText("Нет доступного ключа", { exact: true })).toBeVisible();
    await expect(models).toBeDisabled();
  } finally {
    for (const slot of oldSlots) {
      await db.$client.query("UPDATE ai_provider_credentials SET sealed = $1 WHERE provider = $2", [slot.sealed, slot.provider]);
    }
    await db.$client.query("UPDATE ai_settings SET provider=$1, text_model=$2, vision_model=$3, enabled=$4, revision=$5 WHERE id=1",
      [old.provider, old.text_model, old.vision_model, old.enabled, old.revision]);
    await db.$client.query("DELETE FROM users WHERE id = $1", [login]);
    await db.$client.end();
  }
});
