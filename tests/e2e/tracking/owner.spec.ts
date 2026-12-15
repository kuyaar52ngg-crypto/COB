import { randomBytes, randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type { Catalog, Receipt } from "../../../src/lib/contracts";
import { loginCustomer } from "../customer";

async function register(page: Page) {
  await page.goto("/login?next=/track");
  await page.getByRole("button", { name: "Регистрация" }).click();
  await page.getByLabel("Имя", { exact: true }).fill("Тестовый заказчик");
  await page.getByLabel("Электронная почта").fill(randomUUID() + "@example.invalid");
  await page.getByLabel("Пароль").fill(randomUUID());
  await page.getByRole("button", { name: "Зарегистрироваться" }).click();
  await expect(page).toHaveURL(/\/track$/);
}

async function book(page: Page, origin: string, destination: string) {
  const { data: catalog } = await (await page.request.get(origin + "/api/catalog")).json() as { data: Catalog };
  const directionId = catalog.directions.find(d => d.name === destination)!.id;
  const cart = { directionId, items: [{ kind: "custom", name: "Тестовый состав", quantity: 1, weightKg: "1" }] };
  const headers = { origin };
  const { data: quote } = await (await page.request.post(origin + "/api/quote", { headers, data: cart })).json();
  const response = await page.request.post(origin + "/api/orders", {
    headers, data: {
      ...cart, offer: quote.offer, key: randomUUID(), name: "Тестовый получатель",
      contactKind: "email", contact: "tracking-contact@example.invalid", trackingToken: randomBytes(32).toString("hex"),
    },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).data as Receipt;
}

test("Вход, свои отправления и копирование ссылки на выбранный груз", async ({ page, browser, baseURL }) => {
  const origin = baseURL!;
  await page.setViewportSize({ width: 320, height: 760 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  let issued = 0;
  page.on("request", r => { if (/\/api\/account\/orders\/[^/]+\/link$/.test(r.url())) issued++; });
  await register(page);
  await expect(page.getByRole("heading", { name: "Мои отправления" })).toBeVisible();
  await expect(page.getByText("Отправлений пока нет")).toBeVisible();
  await expect(page.getByLabel("Персональная ссылка")).toHaveCount(0);
  const first = await book(page, origin, "Мирный");
  await page.goto("/");
  await page.getByRole("button", { name: "Меню" }).click();
  await page.getByRole("link", { name: "Отследить груз" }).click();
  await expect(page.getByRole("heading", { name: "Подтверждена" })).toBeVisible();
  await expect(page.getByRole("figure", { name: /Мирный/ })).toBeVisible();
  await expect(page.getByLabel("Персональная ссылка")).toHaveCount(0);
  expect(issued).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  await page.getByRole("button", { name: "Скопировать ссылку", exact: true }).click();
  await expect(page.getByText("Ссылка скопирована.")).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link.startsWith(origin + "/track#")).toBe(true);
  const token = new URL(link).hash.slice(1);
  expect(token.startsWith("cob2.")).toBe(true);
  expect(issued).toBe(1);
  expect((await page.content()).includes(token)).toBe(false);

  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }));
  await page.getByRole("button", { name: "Скопировать ссылку", exact: true }).click();
  const manual = page.getByLabel("Скопируйте ссылку вручную");
  await expect(manual).toBeFocused();
  expect(await manual.inputValue() === link).toBe(true);
  expect(issued).toBe(2);

  const second = await book(page, origin, "Тикси");
  await page.reload();
  const list = page.getByRole("list", { name: "Ваши отправления" });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(list.getByText(second.number, { exact: true })).toBeVisible();
  await list.getByRole("button", { name: /Открыть статус.*Мирный/ }).click();
  await expect(page.getByRole("figure", { name: /Мирный/ })).toBeVisible();
  const visitor = await browser.newPage({ baseURL: origin, viewport: { width: 390, height: 800 } });
  try {
    let leaked = false;
    visitor.on("request", r => { if (r.url().includes(token) || r.headers().referer?.includes(token)) leaked = true; });
    await visitor.goto(link);
    await expect(visitor.getByRole("heading", { name: "Заявка № " + first.number })).toBeVisible();
    expect((await visitor.content()).includes("tracking-contact@example.invalid")).toBe(false);
    expect(leaked).toBe(false);

    await loginCustomer(visitor);
    const another = await book(visitor, origin, "Чокурдах");
    await visitor.goto(origin + "/track");
    await expect(visitor.getByRole("heading", { name: "Заявка № " + another.number })).toBeVisible();
    let ownReads = 0;
    visitor.on("request", r => { if (r.url().startsWith(origin + "/api/account/orders")) ownReads++; });
    await visitor.goto(link);
    await expect(visitor.getByRole("heading", { name: "Заявка № " + first.number })).toBeVisible();
    await expect(visitor.getByRole("heading", { name: "Заявка № " + another.number })).toHaveCount(0);
    expect(ownReads).toBe(0);
    await visitor.getByRole("button", { name: "Мои отправления", exact: true }).click();
    await expect(visitor.getByRole("heading", { name: "Заявка № " + another.number })).toBeVisible();

    await visitor.getByRole("button", { name: "Открыть по ссылке" }).click();
    const field = visitor.getByLabel("Персональная ссылка");
    await field.fill(link);
    await field.press("Enter");
    await expect(visitor.getByRole("heading", { name: "Заявка № " + first.number })).toBeVisible();
    await visitor.getByRole("button", { name: "Меню" }).click();
    await visitor.getByRole("link", { name: "Отследить груз" }).click();
    await expect(visitor).toHaveURL(origin + "/track");
    await expect(visitor.getByRole("heading", { name: "Заявка № " + another.number })).toBeVisible();
  } finally {
    await visitor.close();
  }
});

test("Уход с карточки отменяет ожидающее копирование её ссылки", async ({ page, baseURL }) => {
  const origin = baseURL!;
  await loginCustomer(page);
  await book(page, origin, "Мирный");
  await book(page, origin, "Тикси");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  const delayed = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const done = Promise.withResolvers<void>();
  const linkEndpoint = /\/api\/account\/orders\/[^/]+\/link$/;
  let first = true;
  await page.route(linkEndpoint, async route => {
    if (!first) return route.continue();
    first = false;
    delayed.resolve();
    try {
      await release.promise;
      await route.continue();
    } catch { /* The page has cancelled the delayed request. */ }
    finally { done.resolve(); }
  });
  try {
    await page.goto("/track");
    const copy = page.getByRole("button", { name: "Скопировать ссылку", exact: true });
    await page.getByRole("button", { name: /Открыть статус.*Мирный/ }).click();
    await copy.click();
    await delayed.promise;
    await expect(copy).toBeFocused();
    const cancelled = page.waitForEvent("requestfailed", {
      predicate: r => linkEndpoint.test(r.url()), timeout: 4_000,
    }).then(() => true, () => false);
    const returning = page.waitForResponse(origin + "/api/account/orders");
    await page.getByRole("button", { name: "Все отправления" }).click();
    expect(await cancelled).toBe(true);
    expect((await returning).ok()).toBe(true);
    await expect(page.getByRole("heading", { name: "Мои отправления" })).toBeFocused();
    await page.getByRole("button", { name: /Открыть статус.*Тикси/ }).click();
    await copy.click();
    await expect(page.getByText("Ссылка скопирована.")).toBeVisible();
    const second = await page.evaluate(() => navigator.clipboard.readText());
    expect(second.startsWith(origin + "/track#cob2.")).toBe(true);
    release.resolve();
    await done.promise;
    expect(await page.evaluate(() => navigator.clipboard.readText()) === second).toBe(true);
  } finally {
    release.resolve();
  }
});

test("Кнопки отправления выровнены на широком экране и не перекрываются на телефоне", async ({ page, baseURL }, testInfo) => {
  await page.setViewportSize({ width: 1898, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await loginCustomer(page);
  await book(page, baseURL!, "Мирный");
  await page.goto("/track");

  const buttons = ["Обновить статус", "Скопировать ссылку", "Показать ссылку"]
    .map(name => page.getByRole("button", { name, exact: true }));
  const note = page.getByText(/Тот, у кого есть ссылка/);
  await expect(note).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1898, 390, 320]) {
    await page.setViewportSize({ width, height: width > 500 ? 900 : 800 });
    const boxes = await Promise.all(buttons.map(async button => {
      await expect(button).toBeVisible();
      return (await button.boundingBox())!;
    }));
    for (const box of boxes) {
      expect(box.height, `${width}px: высота кнопки`).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width, `${width}px: край кнопки`).toBeLessThanOrEqual(width);
    }
    if (width === 1898) {
      expect(Math.max(...boxes.map(b => b.y)) - Math.min(...boxes.map(b => b.y)),
        "широкий экран: все три кнопки на одной линии").toBeLessThanOrEqual(1);
    }
    for (const [index, box] of boxes.slice(1).entries()) {
      const previous = boxes[index];
      expect(box.y >= previous.y + previous.height + 4 ||
        (Math.abs(box.y - previous.y) <= 1 && box.x >= previous.x + previous.width + 4),
      `${width}px: кнопка ${index + 2} не перекрывает предыдущую`).toBe(true);
    }
    const belowButtons = Math.max(...boxes.map(b => b.y + b.height));
    expect((await note.boundingBox())!.y).toBeGreaterThan(belowButtons);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`buttons-${width}.png`), fullPage: true, animations: "disabled" });
  }
  await buttons[0].focus();
  await page.keyboard.press("Tab");
  await expect(buttons[1]).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(buttons[2]).toBeFocused();
  await page.keyboard.press("Enter");
  const manual = page.getByLabel("Скопируйте ссылку вручную");
  await expect(manual).toBeFocused();
  const caption = (await note.boundingBox())!;
  expect((await manual.boundingBox())!.y).toBeGreaterThan(caption.y + caption.height);
});
