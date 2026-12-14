import { loginCustomer } from "./customer";
import { temporaryDb } from "./dispatcher/fixtures";
import { prepareRehearsal } from "../../src/db/seed";
import { expect, test, type Page } from "@playwright/test";
import { basket, buyer } from "./shop/basket";
import { CHOKURDAKH_ID, initialDirections } from "../../src/db/directions";
import { formatDateTime, yakutskDate } from "../../src/lib/format";
import type { Flight } from "../../src/lib/contracts";

async function schedule(page: Page, id: string): Promise<Flight[]> {
  const { data } = await (await page.request.get("/api/catalog")).json();
  return data.flights.filter((f: Flight) => f.directionId === id);
}

async function prepare(page: Page, date: string, width: number, destination?: string) {
  await page.setViewportSize({ width, height: 844 });
  await loginCustomer(page);
  await page.goto("/");
  if (destination) {
    const select = page.getByRole("button", { name: /Куда/ });
    await expect(select).toBeEnabled();
    await select.press("Enter");
    await page.getByRole("combobox").fill(destination);
    await page.keyboard.press("Enter");
  }
  await basket(page);
  const summary = page.getByRole("complementary");
  await expect(summary).toContainText(formatDateTime(date));
  await expect(summary).toContainText("не хватает 0,05 м³");
  await expect(summary).toContainText("9 080 ₽");
  await buyer(page);
  const submit = page.getByRole("button", { name: "Подтвердить заявку" });
  await submit.focus();
  await expect(submit).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  if (width === 390) {
    await expect(submit).toBeInViewport({ ratio: 1 });
    const total = summary.getByText(/9\s080\s₽/).filter({ visible: true }).last();
    await expect(total).toBeInViewport({ ratio: 1 });
    await expect.poll(() => total.evaluate(el => {
      const box = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(box.x + 5, box.y + box.height / 2));
    })).toBe(true);
  }
  return submit;
}

test("А: оформление, фильтр по дате и направлению, двойная отмена", async ({ page, baseURL }) => {
  const [first, second] = await schedule(page, CHOKURDAKH_ID);
  const submit = await prepare(page, second.departureAt, 390);
  const response = page.waitForResponse("**/api/orders");
  await submit.press("Enter");
  const { data } = await (await response).json();
  expect(data).toMatchObject({ departureAt: second.departureAt, totalKop: 908000 });
  await expect(page.getByText("№ " + data.number)).toBeVisible();
  const details = "/api/dispatcher/flights/" + second.id + "/orders";
  expect((await page.request.get(details)).status()).toBe(403);
  await page.getByRole("button", { name: "Меню" }).press("Enter");
  await page.getByRole("button", { name: "Выйти" }).press("Enter");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "Войти", exact: true })).toBeEnabled();
  await page.getByLabel("Почта или логин").fill(process.env.DISPATCHER_LOGIN!);
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Пароль")).toBeFocused();
  await page.keyboard.insertText(process.env.DISPATCHER_PASSWORD!);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/dispatcher$/);
  await page.getByLabel("Направление").selectOption(CHOKURDAKH_ID);
  await page.getByLabel("Дата отправления").fill(yakutskDate(second.departureAt));
  await page.getByRole("button", { name: "Применить" }).press("Enter");
  await expect(page.getByText("Рейсов · 1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Заявки.*Чокурдах/ }).press("Enter");
  const dialog = page.getByRole("dialog");
  for (const text of [data.number, "3 960 кг", "15,8 м³", "Коробка"]) await expect(dialog).toContainText(text);
  const result = await schedule(page, CHOKURDAKH_ID);
  expect(result[0]).toEqual(first);
  expect(result[1]).toMatchObject({ remainingG: 3960000, remainingCm3: 15800000 });
  await dialog.getByRole("button", { name: "Отменить заявку" }).press("Enter");
  const cancellation = page.waitForResponse("**/cancel");
  await page.getByRole("button", { name: "Подтвердить отмену" }).press("Enter");
  await expect(dialog.getByText("Отменена", { exact: true })).toBeVisible();
  expect(await schedule(page, CHOKURDAKH_ID)).toEqual([first, second]);
  const repeated = await page.request.post((await cancellation).url(), { data: {}, headers: { origin: baseURL! } });
  expect(repeated.ok()).toBe(true);
  expect(await schedule(page, CHOKURDAKH_ID)).toEqual([first, second]);
  const orders = (await (await page.request.get(details)).json()).data.orders;
  expect(orders.find((o: { number: string }) => o.number === data.number).events.map((e: { status: string }) => e.status))
    .toEqual(["confirmed", "cancelled"]);
});

// Разные направления позволяют провести обе гонки на одном сервере без сброса.
for (const [variant, destination] of [["b", "Тикси"], ["b3", "Жиганск"]] as const) {
  test(variant === "b" ? "Б: одно место" : "Б3: новая дата только с согласия", async ({ browser, page }) => {
    const id = initialDirections.find(d => d.name === destination)!.id;
    const db = temporaryDb();
    try {
      await db.transaction(tx => prepareRehearsal(tx, variant, id));
    } finally {
      await db.$client.end();
    }
    const [first, second, third] = await schedule(page, id);
    expect(second).toMatchObject({ remainingG: 100000, remainingCm3: 300000 });
    const other = await browser.newPage();
    try {
      const pages = [page, other];
      const buttons = await Promise.all(pages.map((p, i) => prepare(p, second.departureAt, i ? 390 : 1440, destination)));
      const gate = Promise.withResolvers<void>();
      const keys = new Set<string>();
      let arrived = 0;
      const replies = pages.map(p => p.waitForResponse("**/api/orders"));
      for (const p of pages) {
        await p.route("**/api/orders", async route => {
          keys.add(route.request().postDataJSON().key);
          if (++arrived === 2) gate.resolve();
          await gate.promise;
          await route.continue();
        }, { times: 1 });
      }
      await Promise.all(buttons.map(button => button.press("Enter")));
      const responses = await Promise.all(replies);
      expect(keys.size).toBe(2);
      expect(responses.map(r => r.status()).sort()).toEqual([201, 409]);
      const loser = responses.findIndex(r => r.status() === 409);
      const winner = 1 - loser;
      const number = (await responses[winner].json()).data.number;
      await expect(pages[winner].getByText("№ " + number)).toBeVisible();
      await expect(buttons[loser]).toBeDisabled();
      const after = await schedule(page, id);
      expect(after[0]).toEqual(first);
      expect(after[1]).toMatchObject({ remainingG: 60000, remainingCm3: 100000 });
      const summary = pages[loser].getByRole("complementary");
      if (variant === "b") {
        await expect(summary).toContainText("недостаточно места");
        expect(after).toHaveLength(2);
      } else {
        await expect(summary).toContainText(formatDateTime(third.departureAt));
        expect(after[2]).toMatchObject({ remainingG: 4000000, remainingCm3: 16000000 });
        await summary.getByRole("checkbox", { name: /новые условия/ }).press("Space");
        await buttons[loser].press("Enter");
        await expect(pages[loser].getByText("Заявка подтверждена")).toBeVisible();
        expect((await schedule(page, id))[2]).toMatchObject({ remainingG: 3960000, remainingCm3: 15800000 });
      }
    } finally {
      await other.close();
    }
  });
}
