import { expect, test } from "@playwright/test";
import { temporaryDb } from "../dispatcher/fixtures";

test("Атлас: единственный рейс, мобильная заявка и пустое расписание", async ({ page }) => {
  // Only touch rows in the disposable, guarded test database. Restore other tests' records.
  const db = temporaryDb();
  const changed: string[] = [];
  const closed: string[] = [];
  try {
    const hidden = await db.$client.query("UPDATE directions SET active=false WHERE active AND name <> 'Депутатский' RETURNING id");
    changed.push(...hidden.rows.map(row => row.id));
    const departures = await db.$client.query(`
      SELECT f.id, f.departure_at FROM flights f JOIN directions d ON d.id=f.direction_id
      WHERE f.open AND d.active AND f.departure_at > now() ORDER BY f.departure_at
    `);
    expect(departures.rowCount).toBeGreaterThan(0);
    const [first, ...rest] = departures.rows;
    const closeFlights = async (ids: string[]) => {
      await db.$client.query("UPDATE flights SET open=false WHERE id = ANY($1)", [ids]);
      closed.push(...ids);
    };
    await closeFlights(rest.map(row => row.id));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const map = page.getByRole("figure", { name: /Якутск.*Депутатский/ });
    await expect(map).toBeVisible();
    await expect(page.getByRole("button", { name: /Куда/ })).toBeEnabled();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: ".local/scenes/atlas-phone.png", fullPage: true });
    await expect(page.locator("main time")).toHaveCount(1);
    await expect(page.locator("main time")).toHaveAttribute("datetime", first.departure_at.toISOString());
    await expect(page.getByText(/по Якутску/).first()).toBeInViewport();
    for (const action of [page.getByRole("link", { name: "Выбрать товары" }), page.getByRole("button", { name: "Добавить свой груз" })]) {
      await expect(action).toBeInViewport({ ratio: 1 });
      expect((await action.boundingBox())!.y).toBeLessThan((await map.boundingBox())!.y);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await page.screenshot({ path: ".local/scenes/atlas-desktop.png", fullPage: true });
    await closeFlights([first.id]);
    await page.reload();
    await expect(page.locator("main time")).toHaveCount(0);
    await expect(page.getByText("Пока нет запланированных рейсов")).toBeVisible();
    const last = await db.$client.query("UPDATE directions SET active=false WHERE active RETURNING id");
    changed.push(...last.rows.map(row => row.id));
    await page.reload();
    await expect(page.getByRole("button", { name: /Куда/ })).toBeDisabled();
    await expect(page.getByText("Пока нет доступных направлений.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Повторить" })).toBeVisible();
  } finally {
    await db.$client.query("UPDATE directions SET active=true WHERE id = ANY($1)", [changed]);
    await db.$client.query("UPDATE flights SET open=true WHERE id = ANY($1)", [closed]);
    await db.$client.end();
  }
});

test("Атлас: точки доступны без перекрытий, выбор с клавиатуры сохраняет схему без анимации", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/");
  const map = page.getByRole("figure", { name: /Якутск/ });
  await expect(map.getByRole("button", { name: "На карте · Тикси" })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => map.getByRole("button", { name: /На карте/ }).evaluateAll(nodes => {
      const boxes = nodes.map(n => n.getBoundingClientRect());
      return boxes.filter((a, idx) => boxes.slice(idx + 1).some(b =>
        b.left < a.right && a.left < b.right && b.top < a.bottom && a.top < b.bottom)).length;
    })).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await map.getByRole("button", { name: "На карте · Мирный" }).press("Enter");
  await expect(page.getByRole("button", { name: /Куда/ })).toContainText("Мирный");
  await expect(map).toHaveAccessibleName(/Якутск.*Мирный/);
  expect(await map.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
});

test("Атлас возвращается к полному маршруту при смене через поиск, фокус не теряется", async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const map = page.getByRole("figure", { name: /Якутск/ });
  const zoom = map.getByRole("button", { name: "Отдалить карту" });
  const route = page.getByRole("button", { name: /Куда/ });
  await expect(route).toBeEnabled();
  await map.getByRole("button", { name: "Приблизить пункт назначения" }).press("Enter");
  await expect(zoom).toBeEnabled();
  await route.press("Enter");
  const field = page.getByRole("combobox", { name: "Пункт или район" });
  await field.fill("Депутатский");
  await field.press("Enter");
  await expect(route).toBeFocused();
  await expect(map).toHaveAccessibleName(/Якутск.*Депутатский/);
  await expect(zoom).toBeDisabled();
  await map.getByRole("button", { name: "На карте · Мирный" }).press("Enter");
  await expect(map).toBeFocused();
  await expect(map).toHaveAccessibleName(/Якутск.*Мирный/);
});

test("Атлас: подписи маршрута не перекрывают масштабирование на узком экране", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.goto("/");
  const route = page.getByRole("button", { name: /Куда/ });
  await expect(route).toBeEnabled();
  await route.press("Enter");
  const query = page.getByRole("combobox", { name: "Пункт или район" });
  await query.fill("Ленск");
  await query.press("Enter");
  const map = page.getByRole("figure", { name: "Якутск → Ленск" });
  await expect(map).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 350, 390, 565]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => map.evaluate(figure => {
      const labels = [...figure.querySelectorAll("span")].filter(element => ["Ленск", "Якутск"].includes(element.textContent ?? ""));
      const controls = [...figure.querySelectorAll('button[aria-label*="карту"], button[aria-label*="Приблизить"]')]
        .map(button => button.getBoundingClientRect());
      return labels.length === 2 && controls.length === 2 && labels.every(label => {
        const bounds = label.getBoundingClientRect();
        const frame = label.parentElement!.getBoundingClientRect();
        return bounds.left >= frame.left && bounds.right <= frame.right && bounds.top >= frame.top && bounds.bottom <= frame.bottom
          && controls.every(control =>
            bounds.right <= control.left || control.right <= bounds.left || bounds.bottom <= control.top || control.bottom <= bounds.top);
      });
    })).toBe(true);
  }
});
