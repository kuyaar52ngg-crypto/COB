import { expect, test } from "@playwright/test";
import { basket } from "../shop/basket";

test("помощник на главной показывает расчёт и возвращает фокус к тарифам", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto("/");
  await basket(page);
  await page.getByRole("button", { name: "Помощник по доставке" }).press("Enter");
  const panel = page.getByRole("dialog", { name: "Помощник по доставке" });
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Как посчитали доставку?" }).press("Enter");
  await expect(panel.getByText("Справка", { exact: true })).toBeVisible();
  await expect(panel.getByText(/Всего с товарами: 9\s080\s₽/u)).toBeVisible();
  await panel.getByRole("button", { name: "К расчёту" }).click();
  await expect(panel).not.toBeVisible();
  await expect(page.locator("#tariff-details summary")).toBeFocused();
  await expect(page.getByText("По весу, 100 ₽/кг")).toBeVisible();
});

test("на телефоне справка остаётся доступна после отказа API", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Помощник по доставке" });
  await trigger.click();
  const panel = page.getByRole("dialog", { name: "Помощник по доставке" });
  await panel.getByLabel("Свой вопрос").fill("Что в новостях?");
  await panel.getByRole("button", { name: "Спросить" }).click();
  await expect(panel.getByText(/Выберите готовый вопрос/u)).toBeVisible();
  await page.route("**/api/assistant", route => route.abort());
  await panel.getByRole("button", { name: "Как добавить свою коробку?" }).click();
  await expect(panel.getByText(/Отправить свой груз можно и без товаров/u)).toBeVisible();
  await expect(panel.getByText("Справка", { exact: true })).toBeVisible();
  const bounds = await panel.boundingBox();
  expect(bounds?.x).toBe(0);
  expect(bounds?.width).toBe(390);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await page.getByRole("button", { name: "Добавить свой груз" }).click();
  await expect(page.getByRole("dialog", { name: "Добавить свой груз" })).toBeVisible();
});
