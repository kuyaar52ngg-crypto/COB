import { test, expect, type Page } from "@playwright/test";
import { resetDispatcherAttempts } from "../dispatcher/fixtures";

async function dispatcher(page: Page, origin: string) {
  await resetDispatcherAttempts();
  const { csrfToken } = await (await page.request.get("/api/auth/csrf")).json();
  await page.request.post("/api/auth/callback/credentials", {
    headers: { origin, "X-Auth-Return-Redirect": "1" },
    form: { login: process.env.DISPATCHER_LOGIN!, password: process.env.DISPATCHER_PASSWORD!, csrfToken },
  });
  await page.goto("/dispatcher");
  await expect(page).toHaveURL(/\/dispatcher$/);
}

test("объёмная погрузка в кабинете и превью на телефоне", async ({ page, baseURL }) => {
  await dispatcher(page, baseURL!);
  await page.getByRole("button", { name: /Заявки.*Чокурдах/ }).first().click();
  const scene = page.getByRole("img", { name: /Погрузка/ });
  await expect(scene).toBeVisible();
  if (await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"))) {
    await expect(scene.locator("canvas")).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(2000);
    await scene.screenshot({path:".local/scenes/truck.png"});
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(scene.locator("canvas")).toHaveCount(0);
  await expect(scene.locator("img")).toBeVisible();
});

test("установка точки на схеме без WebGL", async ({ page, baseURL }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await dispatcher(page, baseURL!);
  await page.getByRole("button", { name: "Направления" }).click();
  await page.getByRole("button", { name: "Добавить пункт" }).click();
  await page.getByRole("img", { name: "Выбор точки в Якутии" }).click();
  await expect(page.getByLabel("Широта")).toHaveValue(/^6\d/);
  await expect(page.getByLabel("Долгота")).toHaveValue(/^13\d/);
});

test("направление с карты на телефоне без WebGL", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.goto("/");
  const tiksi = page.getByRole("button", { name: "На карте · Тикси" });
  await expect(tiksi).toBeVisible();
  await page.getByRole("figure").first().screenshot({path:".local/scenes/mobile.png"});
  await tiksi.click();
  await expect(page.getByRole("button", { name: /Куда/ })).toContainText("Тикси");
  await expect(page.getByRole("figure", { name: /Якутск.*Тикси/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("маршрут на широком экране", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.goto("/");
  const map = page.getByRole("figure", { name: /Якутск/ });
  await expect(map).toBeVisible();
  if (await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"))) {
    await expect(map.locator("canvas")).toBeVisible({ timeout: 20000 });
    await expect(map.locator("canvas")).toBeInViewport();
    await expect(map.locator("canvas")).toHaveCSS("visibility", "visible");
    await expect(map.locator(".maplibregl-map")).toHaveCSS("opacity", "1");
  }
  await page.waitForTimeout(1500);
  await map.screenshot({path:".local/scenes/wide.png"});
  await map.getByRole("button", { name: "На карте · Мирный" }).click();
  await expect(page.getByRole("button", { name: /Куда/ })).toContainText("Мирный");
});
