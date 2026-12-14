import sharp from "sharp";
import { loginCustomer } from "../customer";
import { expect, test } from "@playwright/test";
import { basket, buyer, cargo } from "./basket";

test("Свой груз без покупок, проверка ввода, редактирование и удаление", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginCustomer(page);
  await page.goto("/");
  const dialog = await cargo(page);
  await dialog.getByLabel("Название груза").fill("Книги");
  const quantity = dialog.getByLabel("Количество упаковок");
  await quantity.fill("1.2");
  await dialog.getByLabel(/Вес/).fill("0");
  const add = dialog.getByRole("button", { name: "Добавить в заявку" });
  await add.press("Enter");
  await expect(quantity).toBeFocused();
  await expect(dialog.locator('[aria-invalid="true"]')).toHaveCount(2);
  await quantity.fill("1");
  await dialog.getByLabel(/Вес/).fill("20");
  await add.press("Enter");
  const summary = page.getByRole("complementary");
  await expect(summary).toContainText("3 850 ₽");
  await expect(summary).toContainText("Продукты0 ₽");
  await cargo(page);
  await dialog.getByLabel("Название груза").fill("Бумага");
  await dialog.getByLabel(/Вес/).fill("1");
  await add.press("Enter");
  await page.getByRole("button", { name: "Изменить · Книги" }).press("Enter");
  await dialog.getByLabel("Название груза").fill("Учебники");
  await dialog.getByRole("button", { name: "Сохранить" }).press("Enter");
  await page.getByRole("button", { name: "Удалить · Бумага" }).press("Enter");
  await expect(summary).toContainText("3 850 ₽");
  await expect(page.getByText("Учебники", { exact: true })).toBeVisible();
  await expect(page.getByText("Бумага", { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("Пример А, новый расчёт после F5, повторное согласие при изменении условий", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginCustomer(page);
  await page.goto("/");
  await basket(page);
  const recalculated = page.waitForResponse(response => response.url().endsWith("/api/quote"));
  await page.reload();
  const summary = page.getByRole("complementary");
  await expect(summary).toContainText("9 080 ₽");
  await expect(summary).toContainText("не хватает 0,05 м³");
  await summary.getByText("Подробный расчёт").press("Enter");
  for (const text of ["4 000 ₽", "5 000 ₽", "4 080 ₽", "40 кг", "0,2 м³"]) {
    await expect(summary).toContainText(text);
  }
  const submit = page.getByRole("button", { name: "Подтвердить заявку" });
  await expect(submit).toBeEnabled();
  await submit.press("Enter");
  await expect(page.getByLabel("Имя", { exact: true })).toBeFocused();
  await expect(page.getByText("Укажите контакт.").last()).toBeVisible();
  await buyer(page);
  const { data } = await (await recalculated).json();
  let count = 0;
  await page.route("**/api/orders", async route => {
    count++;
    if (count === 1) {
      data.totals.totalKop += 500;
      data.totals.goodsKop += 500;
      data.offer = "changed";
      await route.fulfill({ status: 409, json: { ok: false, error: {
        code: "OFFER_CHANGED", message: "Цена изменилась.", quote: data,
      } } });
    } else {
      expect(route.request().postDataJSON().offer).toBe("changed");
      await route.fulfill({ status: 201, json: { ok: true, data: {
        number: "TEST-A", departureAt: data.flight.departureAt, totalKop: 908500,
      } } });
    }
  });
  await submit.press("Enter");
  await expect(summary).toContainText("9 085 ₽");
  await expect(submit).toBeDisabled();
  expect(count).toBe(1);
  await page.getByRole("checkbox", { name: /новые условия/ }).press("Space");
  await submit.press("Enter");
  await expect(page.getByText(/TEST-A/)).toBeVisible();
  expect(count).toBe(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1440);
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toMatch(/Пробный|buyer@/);
});

test("Потерян ответ после резерва последнего места. После F5 повторяется исходная заявка", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginCustomer(page);
  await page.goto("/");
  const destination = page.getByRole("button", { name: /Куда/ });
  await expect(destination).toBeEnabled();
  await destination.press("Enter");
  await page.getByRole("combobox").fill("Оленёк");
  await page.keyboard.press("Enter");
  const dialog = await cargo(page);
  await dialog.getByLabel("Название груза").fill("Книги");
  // 2 080 кг занимают весь объём рейса при учебном расчёте 130 кг/м³.
  await dialog.getByLabel(/Вес/).fill("2080");
  await expect(dialog.getByRole("status")).toContainText("16 м³");
  await dialog.getByRole("button", { name: "Добавить в заявку" }).press("Enter");
  await buyer(page);
  const submit = page.getByRole("button", { name: "Подтвердить заявку" });
  await expect(submit).toBeEnabled();
  const summary = page.getByRole("complementary");
  const original = await summary.getByText(/по Якутску/).first().innerText();
  let number = "";
  await page.route("**/api/orders", async route => {
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    number = (await response.json()).data.number;
    await route.abort("failed");
  }, { times: 1 });
  await submit.press("Enter");
  await expect(summary).toContainText("Ответ не получен");
  expect(number).not.toBe("");
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toMatch(/Пробный|buyer@/);
  const next = page.waitForResponse(response => response.url().endsWith("/api/quote"));
  await page.reload();
  await next;
  await expect(summary).toContainText(original);
  await expect(summary.getByText(/по Якутску/)).toHaveCount(1);
  await buyer(page);
  await page.getByRole("button", { name: "Повторить", exact: true }).press("Enter");
  await expect(page.getByText("Заявка уже оформлена")).toBeVisible();
  await expect(page.getByText(number, { exact: false })).toBeVisible();
});

test("На телефоне у кнопки видно отсутствие мест, после исправления есть дата. Старый ответ не подтверждается", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginCustomer(page);
  await page.goto("/");
  const dialog = await cargo(page);
  const longName = "Книги".repeat(24);
  await dialog.getByLabel("Название груза").fill(longName);
  await dialog.getByLabel(/Вес/).fill("4001");
  await dialog.getByRole("button", { name: "Добавить в заявку" }).press("Enter");
  const summary = page.getByRole("complementary");
  await expect(summary).toContainText("превышает вместимость");
  await buyer(page);
  const submit = page.getByRole("button", { name: "Подтвердить заявку" });
  await expect(submit).toBeDisabled();
  await page.getByLabel("Электронная почта", { exact: true }).press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByText("Груз слишком велик")).toBeInViewport();
  await page.getByRole("button", { name: /Изменить · Книги/ }).press("Enter");
  await dialog.getByLabel(/Вес/).fill("20");
  await dialog.getByRole("button", { name: "Сохранить" }).press("Enter");
  await expect(submit).toBeEnabled();
  await expect(summary.getByText(/Отправление /)).toBeInViewport();
  await page.route("**/api/quote", route => route.abort(), { times: 1 });
  await page.getByRole("button", { name: /Увеличить количество/ }).press("Enter");
  await expect(submit).toBeDisabled();
  await summary.getByRole("button", { name: "Повторить" }).press("Enter");
  await expect(summary).toContainText("7 700 ₽");
  await expect(submit).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("Фото добровольное: согласие до отправки, без модели оформление продолжается по весу", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const dialog = await cargo(page);
  await dialog.getByLabel("Название груза").fill("Демо-книги");
  await dialog.getByLabel(/Вес/).fill("13");
  const file = dialog.getByLabel("Фото груза");
  await file.setInputFiles({ name: "wrong.txt", mimeType: "text/plain", buffer: Buffer.from("wrong") });
  await expect(dialog.getByRole("alert")).toContainText("JPEG");
  const image = await sharp({ create: { width: 64, height: 48, channels: 3, background: "#456" } }).jpeg().toBuffer();
  let sent = 0;
  page.on("request", req => { if (req.url().endsWith("/api/cargo/estimate")) sent++; });
  await file.setInputFiles({ name: "test.jpg", mimeType: "image/jpeg", buffer: image });
  const estimate = dialog.getByRole("button", { name: "Оценить по фото" });
  await expect(estimate).toBeDisabled();
  expect(sent).toBe(0);
  await dialog.getByRole("checkbox").check();
  const event = page.waitForRequest("**/api/cargo/estimate");
  await estimate.click();
  const request = await event;
  expect(request.headers()).toMatchObject({ "x-cargo-consent": "1", "x-cargo-weight-kg": "13" });
  expect(request.headers()["content-type"]).toBe("image/jpeg");
  // Браузер не показывает тело File через postDataBuffer. Ответ возможен только после декодирования фото.
  expect((await request.response())?.status()).toBe(503);
  await expect(dialog.getByRole("alert")).toContainText("Продолжите по весу", { timeout: 20_000 });
  await dialog.getByRole("button", { name: "Добавить в заявку" }).click();
  await expect(page.getByRole("complementary")).toContainText("2 500 ₽");
  expect(sent).toBe(1);
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toMatch(/test\.jpg|image\/|base64/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
