import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { initialDirections } from "../../../src/db/directions";
import { users } from "../../../src/db/schema";
import { hashPassword } from "../../../src/lib/password";
import { temporaryDb } from "../dispatcher/fixtures";

test("администратор настраивает топливо, заказчик видит доплату; отключение возвращает базовую цену", async ({ page, browser, baseURL }) => {
  const db = temporaryDb();
  const login = randomUUID();
  const password = randomUUID();
  try {
    await db.insert(users).values({ login, role: "admin", name: "Тест тарифов", passwordHash: await hashPassword(password) });
  } finally {
    await db.$client.end();
  }
  const { csrfToken } = await (await page.request.get("/api/auth/csrf")).json();
  await page.request.post("/api/auth/callback/credentials", {
    headers: { origin: baseURL!, "X-Auth-Return-Redirect": "1" }, form: { login, password, csrfToken },
  });
  await page.goto("/admin/delivery");
  const direction = initialDirections.find(d => d.name === "Сангар")!;
  const select = page.getByRole("combobox", { name: /Из Якутска в/ });
  const save = page.getByRole("button", { name: "Сохранить тариф" });
  await select.selectOption(direction.id);
  await save.click();
  await expect(page.getByLabel(/Расстояние по маршруту/)).toBeFocused();
  await page.getByLabel(/Расстояние по маршруту/).fill("1000");
  await page.getByLabel(/Цена топлива/).fill("80,00");
  await page.getByLabel(/Расход, л/).fill("20");
  await expect(page.getByText(/5\s200\s₽/)).toBeVisible();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await save.click();
  await expect(page.getByText(/Доплата за топливо включена/)).toBeVisible();
  await page.reload();
  await select.selectOption(direction.id);
  await expect(page.getByLabel(/Расход, л/)).toHaveValue("20");

  const customer = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } });
  try {
    await customer.goto("/");
    await customer.getByRole("button", { name: /Куда/ }).click();
    await customer.getByRole("combobox").fill(direction.name);
    await customer.keyboard.press("Enter");
    await customer.getByRole("link", { name: "Выбрать товары" }).click();
    await customer.getByRole("button", { name: /Добавить · Масло/ }).click();
    await customer.getByRole("link", { name: "К оформлению" }).click();
    const summary = customer.locator("#cart-summary");
    await expect(summary).toContainText("3 048 ₽");
    await expect(summary.getByText("В том числе топливо")).toBeVisible();
    await summary.getByText("Подробный расчёт").click();
    await expect(summary.getByText(/1\s000 км · 20 л\/100 км/)).toBeVisible();
    expect(await customer.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    await page.getByRole("checkbox", { name: /Учитывать топливо/ }).uncheck();
    await save.click();
    await expect(page.getByText(/Действует только базовый тариф/)).toBeVisible();
    await customer.reload();
    await expect(summary).toContainText("3 000 ₽");
    await expect(summary.getByText("В том числе топливо")).toHaveCount(0);
  } finally {
    await customer.close();
  }
});
