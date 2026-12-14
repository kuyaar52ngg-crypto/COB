import { expect, test } from "@playwright/test";

test("Главная ведёт в каталог из PostgreSQL и загружает локальный шрифт", async ({ page }) => {
  const external: string[] = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (["http:", "https:"].includes(url.protocol) && url.hostname !== "127.0.0.1") {
      external.push(url.origin);
    }
  });
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Расписание" })).toHaveAttribute("href", "/schedule");
  await expect(page.getByRole("heading", { name: "Оформить доставку" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/корзин/i);
  await page.getByRole("link", { name: "Продукты" }).click();
  await expect(page).toHaveURL(/\/products$/);
  await expect(page.getByText("Масло Sunny Gold", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Яйца", { exact: true }).first()).toBeVisible();
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].some(font => font.family.includes("Manrope") && font.status === "loaded");
  });
  expect(loaded).toBe(true);
  expect(external).toEqual([]);
});
