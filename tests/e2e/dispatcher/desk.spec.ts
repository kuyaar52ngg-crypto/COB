import { expect, test } from "@playwright/test";
import { fillPage } from "./fixtures";
import { addDays, yakutskDate } from "../../../src/lib/format";

test("кабинет с клавиатуры на телефоне и ноутбуке", async ({ page }) => {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const fit = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dispatcher/login");
  await expect(page.getByLabel("Почта или логин")).toBeVisible({ timeout: 3000 });
  await fit();
  await page.getByLabel("Почта или логин").fill(process.env.DISPATCHER_LOGIN!);
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Пароль")).toBeFocused();
  await page.keyboard.insertText(process.env.DISPATCHER_PASSWORD!);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/dispatcher$/);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 940 });
    await expect(page.getByText("Чокурдах", { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await fit();
    await page.getByRole("button", { name: /Заявки.*Чокурдах/ }).first().press("Enter");
    await expect(page.getByText("demo1@example.invalid", { exact: true })).toBeVisible();
    await fit();
    const cancel = button("Отменить заявку").first();
    await cancel.press("Enter");
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await expect(button("Оставить")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: /Заявки.*Чокурдах/ }).first()).toBeFocused();
  }
  // Новое открытие требует ответа сервера даже для того же рейса.
  const details = "**/api/dispatcher/flights/*/orders?*";
  const gate = Promise.withResolvers<void>();
  await page.route(details, async route => {
    await gate.promise;
    await route.continue();
  });
  await page.getByRole("button", { name: /Заявки.*Чокурдах/ }).first().press("Enter");
  await expect(page.getByText("Загрузка…")).toBeVisible();
  try {
    expect(await page.getByText("demo1@example.invalid", { exact: true }).count()).toBe(0);
  } finally {
    gate.resolve();
  }
  await expect(page.getByText("demo1@example.invalid", { exact: true })).toBeVisible();
  await page.unroute(details);
  await page.keyboard.press("Escape");
  await button("Создать рейс").press("Enter");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Направление").selectOption({ label: "Саскылах" });
  await dialog.getByLabel("Дата отправления").fill("2020-01-02");
  await dialog.getByLabel("Время по Якутску").fill("09:45");
  await dialog.getByRole("button", { name: "Сохранить" }).press("Enter");
  await expect(dialog.getByLabel("Дата отправления")).toBeFocused();
  await expect(dialog.getByLabel("Время по Якутску")).toHaveValue("09:45");
  const date = addDays(yakutskDate(new Date()), 56);
  await dialog.getByLabel("Дата отправления").fill(date);
  await dialog.getByRole("button", { name: "Сохранить" }).press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(/09:45/).first()).toBeVisible();
  const created = await page.request.get("/api/dispatcher/flights?date=" + date);
  const { data: { flights } } = await created.json();
  await fillPage(flights[0].id);
  await page.getByRole("button", { name: /Заявки.*Саскылах/ }).press("Enter");
  await expect(dialog.getByRole("article")).toHaveCount(10);
  await dialog.getByRole("button", { name: "Следующая страница" }).press("Enter");
  await expect(dialog.getByRole("article")).toHaveCount(1);
  await button("Отменить заявку").press("Enter");
  await button("Подтвердить отмену").press("Enter");
  await expect(dialog.getByText("Отменена", { exact: true })).toBeVisible();
  await expect(dialog.getByText("3 990 кг", { exact: true })).toBeVisible();
  await expect(dialog.getByText("15,99 м³", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await button("Сбросить").press("Enter");
  await expect(page.getByText("100 кг", { exact: true }).first()).toBeVisible();
  await button("Направления").press("Enter");
  await page.getByLabel("Найти пункт или район").fill("аллаих");
  await expect(page.getByText("Чокурдах", { exact: true })).toBeVisible();
  await button("Выйти").press("Enter");
  await expect(page).toHaveURL(/\/login/);
  expect((await page.request.get("/api/dispatcher/flights")).status()).toBe(401);
});
