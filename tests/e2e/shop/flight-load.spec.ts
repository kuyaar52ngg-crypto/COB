import { expect, test } from "@playwright/test";
import { temporaryDb } from "../dispatcher/fixtures";

test("Загрузка привязана к рейсу: вес, объём, полный и почти полный рейс, нет рейсов", async ({ page }) => {
  const db = temporaryDb();
  const name = "Сунтар";
  const load = page.getByRole("group", { name: /Загрузка машины/ });
  const weight = (i: number) => load.nth(i).getByRole("meter", { name: "Вес" });
  const volume = (i: number) => load.nth(i).getByRole("meter", { name: "Объём" });
  const original = await db.$client.query(`
    SELECT f.id, f.remaining_g, f.remaining_cm3, f.departure_at
    FROM flights f JOIN directions d ON d.id=f.direction_id
    WHERE f.open AND d.active AND d.name=$1 AND f.departure_at > now() ORDER BY f.departure_at
  `, [name]);
  const [first, second] = original.rows;
  async function setFree(id: string, weight: number, volume: number) {
    await db.$client.query("UPDATE flights SET remaining_g=$2, remaining_cm3=$3, open=true WHERE id=$1", [id, weight, volume]);
  }
  try {
    expect(original.rowCount).toBe(2);
    await setFree(first.id, 1_000_000, 8_000_000);
    await setFree(second.id, 4_000_000, 16_000_000);
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto("/schedule");
    const search = page.getByRole("searchbox", { name: "Пункт или район" });
    await search.fill(name);
    await expect(load).toHaveCount(2);
    await expect(weight(0)).toHaveAttribute("aria-valuenow", "75");
    await expect(volume(0)).toHaveAttribute("aria-valuenow", "50");
    await expect(load.first()).toContainText("1 000 кг");
    await expect(load.first()).toContainText("8 м³");
    await expect(weight(1)).toHaveAttribute("aria-valuenow", "0");
    await expect(volume(1)).toHaveAttribute("aria-valuenow", "0");
    await expect(load.nth(1)).toContainText("4 000 кг");
    for (const width of [320, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }

    await page.getByRole("button", { name: "Оформить · " + name }).press("Enter");
    await expect(page.getByRole("button", { name: /Куда/ })).toContainText(name);
    await expect(load).toHaveCount(1);
    await expect(weight(0)).toHaveAttribute("aria-valuenow", "75");
    await expect(volume(0)).toHaveAttribute("aria-valuenow", "50");

    await setFree(first.id, 0, 1);
    await page.reload();
    await expect(weight(0)).toHaveAttribute("aria-valuenow", "100");
    await expect(volume(0)).toHaveAttribute("aria-valuetext", />99,9/);
    await expect(load.first()).toContainText("Мест нет");
    await page.getByRole("link", { name: "Выбрать товары" }).press("Enter");
    await page.getByRole("button", { name: /Добавить · Масло/ }).press("Enter");
    await page.getByRole("link", { name: "К оформлению" }).press("Enter");
    const summary = page.getByRole("complementary");
    await expect(summary.locator("time")).toHaveAttribute("datetime", second.departure_at.toISOString());
    await expect(summary.getByRole("meter", { name: "Вес" })).toHaveAttribute("aria-valuenow", "0");

    await setFree(second.id, 3_999_999, 0);
    await page.reload();
    await expect(summary).toContainText("недостаточно места");
    await expect(summary.getByRole("meter")).toHaveCount(0);

    await db.$client.query("UPDATE flights SET open=false WHERE id=ANY($1)", [[first.id, second.id]]);
    await page.reload();
    await expect(page.getByText("Пока нет запланированных рейсов")).toBeVisible();
    await expect(load).toHaveCount(0);
  } finally {
    for (const row of original.rows) await setFree(row.id, row.remaining_g, row.remaining_cm3);
    await db.$client.end();
  }
});
