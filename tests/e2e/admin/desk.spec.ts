import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { users } from "../../../src/db/schema";
import { hashPassword } from "../../../src/lib/password";
import { loginCustomer } from "../customer";
import { temporaryDb } from "../dispatcher/fixtures";

test("гость и заказчик не получают доступ к настройкам", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get("/api/admin/products")).status()).toBe(401);
  await loginCustomer(page);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/account$/);
  expect((await page.request.get("/api/admin/products")).status()).toBe(403);
  await expect(page.getByRole("link", { name: "Админка" })).toHaveCount(0);
});

test("администратор входит через форму, редактирует витрину и переходит к направлениям", async ({ page }) => {
  const db = temporaryDb();
  const login = randomUUID();
  const password = randomUUID();
  try {
    await db.insert(users).values({ login, role: "admin", passwordHash: await hashPassword(password) });
    await page.goto("/login");
    await page.getByLabel("Почта или логин").fill(login);
    await page.getByLabel("Пароль").fill(password);
    await page.getByRole("button", { name: "Войти", exact: true }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto("/login");
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { name: "Управление сайтом" })).toBeVisible();
    for (const href of ["/admin/ai", "/admin/delivery", "/dispatcher", "/dispatcher?tab=directions", "/staff/assistant"]) {
      await expect(page.locator('main a[href="' + href + '"]')).toHaveCount(1);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.getByRole("button", { name: "Добавить товар" }).click();
    const form = page.getByRole("dialog");
    const save = form.getByRole("button", { name: "Сохранить" });
    await save.click();
    await expect(form.getByLabel("Название товара", { exact: false })).toBeFocused();
    const name = "Учебная упаковка";
    await form.getByLabel("Название товара").fill(name);
    await form.getByLabel("Цена, ₽").fill("75,25");
    await form.getByLabel("Масса, кг").fill("0,75");
    await form.getByLabel("Объём, м³").fill("0.001");
    await save.click();
    const edit = page.getByRole("button", { name: "Изменить · " + name });
    await expect(edit).toBeEnabled();
    await edit.click();
    await expect(form.getByLabel("Цена, ₽")).toHaveValue("75.25");
    await form.getByLabel("Цена, ₽").fill("80");
    await save.click();
    await expect(page.getByText("80 ₽", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: /Направления/ }).click();
    await expect(page.getByRole("heading", { name: "Направления" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Помощник" })).toHaveAttribute("href", "/staff/assistant");
    await db.update(users).set({ role: "dispatcher" }).where(eq(users.login, login));
    expect((await page.request.get("/api/admin/products")).status()).toBe(401);
  } finally {
    await db.$client.end();
  }
});
