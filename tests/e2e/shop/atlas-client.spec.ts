import { expect, test } from "@playwright/test";
import { basket } from "./basket";

test("Атлас: клиент видит, какая ставка определяет итог, до входа в кабинет", async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/");
  await basket(page);
  const summary = page.getByRole("complementary");
  await expect(summary).toContainText("9 080 ₽");
  await expect(summary.getByText("Доставка по объёму", { exact: true })).toBeVisible();
  await expect(summary.getByText(/топлив/i)).toHaveCount(0);
  await summary.getByText("Подробный расчёт").press("Enter");
  await expect(summary).toContainText("4 000 ₽");
  await expect(summary).toContainText("5 000 ₽");
  await expect(summary.getByText("В расчёте", { exact: true })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.screenshot({ path: info.outputPath("invoice.png"), fullPage: true });
  await page.getByRole("button", { name: "Войти для оформления" }).click();
  await expect(page).toHaveTitle("Вход | COB");
  await expect(page.getByRole("button", { name: "Регистрация" })).toBeEnabled();
  await page.screenshot({ path: info.outputPath("login.png") });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("Атлас: после удаления последней упаковки клавиатурный фокус остаётся на товаре", async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/products");
  await expect(page).toHaveTitle("Продукты | COB");
  const add = page.getByRole("button", { name: /Добавить · Масло/ });
  await expect(add).toBeEnabled();
  await add.press("Enter");
  await page.getByRole("button", { name: /Уменьшить количество · Масло/ }).press("Enter");
  await expect(add).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /Увеличить количество · Масло/ })).toBeFocused();
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 920 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: info.outputPath("products-" + width + ".png") });
  }
  await page.getByRole("link", { name: "К оформлению" }).click();
  const summary = page.getByRole("complementary");
  await expect(summary.getByText("Доставка по весу", { exact: true })).toBeVisible();
  await expect(summary).toContainText("3 000 ₽");
});
