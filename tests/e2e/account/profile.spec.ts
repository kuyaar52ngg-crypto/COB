import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { shipment, order as makeOrder } from "./fixture";

test("регистрация, проверка профиля и история заказчика", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const email = randomUUID() + "@example.invalid";
  const password = randomUUID();
  const headers = { origin: baseURL! };
  const post = (url: string, data: object) => page.request.post(url, { data, headers });
  const account = { name: "Заказчик", email, password };
  expect((await post("/api/register", { ...account, role: "dispatcher" })).status()).toBe(422);
  await page.goto("/login?next=//example.invalid");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Регистрация").click();
  await page.getByLabel("Имя").fill(account.name);
  await page.getByLabel("Электронная почта").fill(email);
  await page.getByLabel("Пароль").fill(password);
  await button("Зарегистрироваться").click();
  await expect(page).toHaveURL(/\/account$/);
  expect((await post("/api/register", { ...account, email: email.toUpperCase() })).status()).toBe(409);
  const updated = { name: "Новое имя", email: randomUUID() + "@example.invalid" };
  const change = (data: object) => page.request.patch("/api/account", { headers, data });
  expect((await change(updated)).status()).toBe(422);
  expect((await change({ ...updated, password: randomUUID() })).status()).toBe(422);
  const occupied = randomUUID() + "@example.invalid";
  expect((await post("/api/register", { ...account, email: occupied })).ok()).toBeTruthy();
  expect((await change({ ...updated, email: occupied, password })).status()).toBe(409);
  await page.getByLabel("Имя").fill(updated.name);
  await page.getByLabel("Электронная почта").fill(updated.email);
  await page.getByLabel("Текущий пароль").fill(password);
  await button("Сохранить").click();
  await expect(page.getByText("Профиль обновлён")).toBeVisible();
  const session = await (await page.request.get("/api/auth/session")).json();
  expect(session.user).toMatchObject({ name: updated.name, role: "customer" });
  const quote = (await (await post("/api/quote", shipment)).json()).data;
  const receipt = (await (await post("/api/orders", makeOrder(quote.offer))).json()).data;
  await page.reload();
  await expect(page.getByLabel("Электронная почта")).toHaveValue(updated.email);
  await expect(page.getByText(receipt.number)).toBeVisible();
  await expect(page.getByText(/Масло Sunny Gold/)).toBeVisible();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 920 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await button("Отменить заявку").click();
  await button("Подтвердить отмену").click();
  await expect(page.getByText("Отменена", { exact: true })).toBeVisible();
});
