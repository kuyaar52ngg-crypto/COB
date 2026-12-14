import { randomUUID } from "node:crypto";
import { users } from "../../../src/db/schema";
import { hashPassword } from "../../../src/lib/password";
import { expect, test } from "@playwright/test";
import { loginCustomer } from "../customer";
import { resetDispatcherAttempts, temporaryDb } from "../dispatcher/fixtures";

test("помощник смены: вход диспетчера, уточнение, повтор и очистка на телефоне и ПК", async ({ page }) => {
  await resetDispatcherAttempts();
  await page.goto("/staff/assistant");
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel("Почта или логин").fill(process.env.DISPATCHER_LOGIN!);
  await page.getByLabel("Пароль").fill(process.env.DISPATCHER_PASSWORD!);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).toHaveURL(/\/dispatcher$/);
  await page.getByRole("link", { name: "Помощник", exact: true }).click();
  const log = page.getByRole("log");
  const input = page.getByRole("textbox", { name: "Вопрос помощнику" });
  await page.setViewportSize({ width: 360, height: 780 });
  await expect(input).toBeVisible();
  await page.getByRole("button", { name: "Где мало места?" }).click();
  await expect(log.getByText(/Свободно:/).first()).toBeVisible();
  await input.fill("А в Тикси?");
  await input.press("Enter");
  await expect(log.getByText(/Пункт: Тикси/)).toBeVisible();
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(input).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.route("**/api/staff/assistant", route => route.abort(), { times: 1 });
  await input.fill("Сводка по заявкам");
  await input.press("Enter");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Нет ответа");
  await expect(input).toHaveValue("Сводка по заявкам");
  await input.press("Enter");
  await expect(log.getByText(/Все заявки ·/)).toBeVisible();
  await page.getByRole("button", { name: "Новый чат" }).click();
  await expect(log).toBeEmpty();
  await expect(input).toBeFocused();
  await expect(page.getByRole("link", { name: "Настройки AI" })).toHaveCount(0);
  await resetDispatcherAttempts();
});

test("у покупателя нет доступа ни к странице, ни к API помощника", async ({ page, baseURL }) => {
  await loginCustomer(page);
  await page.goto("/staff/assistant");
  await expect(page).not.toHaveURL(/\/staff\/assistant/);
  await expect(page.getByRole("log")).toHaveCount(0);
  const response = await page.request.post("/api/staff/assistant", {
    data: { question: "Сводка" }, headers: { origin: baseURL! },
  });
  expect(response.status()).toBe(403);
});

test("помощник администратора показывает только внутренние переходы к настройкам", async ({ page, baseURL }) => {
  const db = temporaryDb();
  const login = randomUUID(), password = randomUUID();
  try {
    await db.insert(users).values({ login, role: "admin", passwordHash: await hashPassword(password) });
    const { csrfToken } = await (await page.request.get("/api/auth/csrf")).json();
    await page.request.post("/api/auth/callback/credentials", {
      headers: { origin: baseURL!, "X-Auth-Return-Redirect": "1" }, form: { login, password, csrfToken },
    });
    await page.goto("/staff/assistant");
    await page.getByRole("button", { name: "Как настроить AI?" }).click();
    const log = page.getByRole("log");
    await expect(log.getByRole("link", { name: "Настройки AI" })).toHaveAttribute("href", "/admin/ai");
    const question = page.getByRole("textbox", { name: "Вопрос помощнику" });
    await question.fill("Как рассчитывается тариф?");
    await question.press("Enter");
    await expect(log.getByRole("link", { name: "Настройки доставки" })).toHaveAttribute("href", "/admin/delivery");
  } finally {
    await db.$client.end();
  }
});
