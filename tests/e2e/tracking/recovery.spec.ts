import { expect, test } from "@playwright/test";

test("Форма отслеживания становится доступной только после готовности к вводу", async ({ page }) => {
  const scripts = Promise.withResolvers<void>();
  await page.route("**/_next/**", async route => {
    if (route.request().resourceType() === "script") await scripts.promise;
    await route.continue();
  });
  const field = page.getByLabel("Персональная ссылка");
  const submit = page.getByRole("button", { name: "Показать статус" });
  try {
    await page.goto("/track", { waitUntil: "commit" });
    await expect(field).toBeVisible();
    await expect(field).toBeDisabled();
    await expect(submit).toBeDisabled();
  } finally {
    scripts.resolve();
  }
  await expect(field).toBeEnabled();
  await expect(submit).toBeEnabled();
  await field.press("Enter");
  await expect(field).toBeFocused();
  await expect(field).toHaveAccessibleDescription(/Вставьте полную ссылку/);
});

test("Отслеживание на узком экране: подсказка, повтор после сбоя, история и другая ссылка", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  let offline = true;
  await page.route("**/api/track", route => offline ? route.abort() : route.fulfill({ json: {
    ok: true,
    data: {
      number: "TEST-17", status: "in_transit", departureAt: "2026-12-09T01:00:00Z",
      destination: { name: "Чокурдах", lat: 70.62, lng: 147.9 },
      events: [
        { status: "confirmed", at: "2026-12-08T01:00:00Z" },
        { status: "in_transit", at: "2026-12-09T01:05:00Z" },
      ],
    },
  } }));
  await page.goto("/track");
  const field = page.getByLabel("Персональная ссылка");
  await expect(field).toBeEnabled();
  await field.press("Enter");
  await expect(field).toBeFocused();
  await expect(field).toHaveAccessibleDescription(/Вставьте полную ссылку/);
  await expect(page).toHaveTitle(/Отследить груз.*COB/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex.*nofollow/);
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  expect(await fits()).toBe(true);

  await field.fill(baseURL + "/track#" + "a".repeat(128));
  await field.press("Enter");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Проверьте соединение");
  offline = false;
  await page.getByRole("button", { name: "Обновить статус" }).press("Enter");
  await expect(page.getByRole("heading", { name: "В пути" })).toBeVisible();
  const timeline = page.getByRole("list", { name: "История доставки" });
  await expect(timeline.getByRole("listitem")).toHaveCount(2);
  await expect(timeline.locator('[aria-current="step"]')).toContainText("В пути");
  await expect(page.getByRole("figure", { name: /Чокурдах/ })).toBeVisible();
  expect(await fits()).toBe(true);

  await page.getByRole("button", { name: "Другая ссылка" }).press("Enter");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("");
  await expect(page.getByText(/TEST-17/)).toHaveCount(0);
});
