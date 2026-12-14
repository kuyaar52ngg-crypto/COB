import { expect, type Page } from "@playwright/test";

export async function cargo(page: Page) {
  const add = page.getByRole("button", { name: "Добавить свой груз" });
  await expect(add).toBeEnabled();
  await add.press("Enter");
  return page.getByRole("dialog");
}

export async function buyer(page: Page) {
  await page.getByLabel("Имя", { exact: true }).fill("Пробный заказчик");
  await page.getByLabel("Способ связи").selectOption("email");
  await page.getByLabel("Электронная почта", { exact: true }).fill("buyer@example.invalid");
}

export async function basket(page: Page) {
  await page.getByRole("link", { name: "Выбрать товары" }).press("Enter");
  const add = page.getByRole("button", { name: /Добавить · Масло/ });
  await expect(add).toBeEnabled();
  await add.press("Enter");
  await page.getByRole("button", { name: /Увеличить количество · Масло/ }).press("Enter");
  await page.getByRole("button", { name: /Добавить · Яйца/ }).press("Enter");
  const more = page.getByRole("button", { name: /Увеличить количество · Яйца/ });
  for (let i = 0; i < 3; i++) await more.press("Enter");
  await expect(page.getByText(/4 десятка → 40 яиц/)).toBeVisible();
  await page.getByRole("link", { name: "К оформлению" }).press("Enter");
  const dialog = await cargo(page);
  await dialog.getByLabel("Название груза").fill("Коробка");
  await dialog.getByLabel(/Вес/).fill("13");
  await expect(dialog.getByLabel(/Объём/)).toHaveCount(0);
  await expect(dialog.getByRole("status")).toContainText("0,1 м³");
  await dialog.getByRole("button", { name: "Добавить в заявку" }).press("Enter");
}
