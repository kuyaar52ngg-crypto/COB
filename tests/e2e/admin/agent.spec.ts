import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test as browserTest, type Page } from "@playwright/test";
import type { AdminAgentDraft, AdminAgentDraftResponse, AdminAgentMutation } from "../../../src/lib/admin-agent";
import { addDays, departureAt, yakutskDate } from "../../../src/lib/format";
import { hashPassword } from "../../../src/lib/password";
import { temporaryDb } from "../dispatcher/fixtures";

type LocalDb = ReturnType<typeof temporaryDb>;

async function withRole(page: Page, role: "admin" | "dispatcher", run: (db: LocalDb) => Promise<void>) {
  const db = temporaryDb(); // Исключительно отдельная локальная PostgreSQL.
  const login = "agent-test-" + randomUUID();
  const password = randomUUID();
  try {
    await db.$client.query("INSERT INTO users(id, role, login, password_hash) VALUES ($1, $2, $1, $3)",
      [login, role, await hashPassword(password)]);
    await page.goto("/login");
    await page.getByLabel("Почта или логин").fill(login);
    await page.getByLabel("Пароль").fill(password);
    await page.getByRole("button", { name: "Войти", exact: true }).click();
    await expect(page).toHaveURL(role === "admin" ? /\/admin$/ : /\/dispatcher$/);
    await run(db);
  } finally {
    await db.$client.query("DELETE FROM users WHERE id = $1", [login]);
    await db.$client.end();
  }
}

const test = browserTest.extend<{ adminDb: LocalDb; readyAgent: Page }>({
  adminDb: async ({ page }, withFixture) => withRole(page, "admin", withFixture),
  readyAgent: async ({ page, baseURL, adminDb: db }, withFixture) => {
    const { rows: [settings] } = await db.$client.query("SELECT provider, text_model, vision_model, enabled, revision FROM ai_settings WHERE id = 1");
    const { rows: [credential] } = await db.$client.query("SELECT sealed FROM ai_provider_credentials WHERE provider = 'openrouter'");
    try {
      // API сохраняет синтетический ключ, но не вызывает провайдера. POST агента
      // в этих тестах подменяется Playwright; реальная модель и запись не используются.
      const key = await page.request.post("/api/admin/ai", {
        headers: { origin: baseURL! },
        data: { action: "setKey", provider: "openrouter", key: "fixture-openrouter-never-send", revision: settings.revision },
      });
      expect(key.status()).toBe(200);
      await db.$client.query("UPDATE ai_settings SET provider = 'openrouter', text_model = 'fixture/draft:free', enabled = true WHERE id = 1");
      await page.getByRole("link", { name: /ИИ-агент/ }).click();
      await expect(page).toHaveURL(/\/admin\/agent$/);
      await expect(page.getByText("Агент готов к работе", { exact: true })).toBeVisible();
      await withFixture(page);
    } finally {
      await db.$client.query("UPDATE ai_provider_credentials SET sealed = $1 WHERE provider = 'openrouter'", [credential.sealed]);
      await db.$client.query(
        "UPDATE ai_settings SET provider = $1, text_model = $2, vision_model = $3, enabled = $4, revision = $5 WHERE id = 1",
        [settings.provider, settings.text_model, settings.vision_model, settings.enabled, settings.revision],
      );
    }
  },
});

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });
const prompt = (page: Page) => page.getByLabel("Задание для агента");
const expiry = () => new Date(Date.now() + 10 * 60 * 1000).toISOString();
const success = <T>(data: T) => ({ ok: true, data } as const);

async function fit(page: Page, ...widths: number[]) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 860 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
}

async function checkAccessibility(page: Page) {
  const result = await new AxeBuilder({ page }).include("main")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(result.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(node => node.target) }))).toEqual([]);
}

test("страница ИИ-агента требует роль администратора", async ({ page }) => {
  await page.goto("/admin/agent");
  await expect(page).toHaveURL(/\/login$/);
  await withRole(page, "dispatcher", async () => {
    await page.goto("/admin/agent");
    await expect(page).toHaveURL(/\/dispatcher$/);
    await expect(heading(page, "ИИ-агент")).toHaveCount(0);
  });
});

test("без ключа видны настройки, ручные разделы и текущие данные COB", async ({ page, adminDb }) => {
  const { rows: [{ total }] } = await adminDb.$client.query("SELECT count(*)::int AS total FROM directions WHERE active");
  await page.getByRole("link", { name: /ИИ-агент/ }).click();
  await expect(heading(page, "Нет ключа провайдера")).toBeVisible();
  await expect(page.getByRole("link", { name: "Настройки ИИ" })).toHaveAttribute("href", "/admin/ai");
  await expect(page.getByRole("link", { name: "Создать рейс вручную" })).toHaveAttribute("href", "/dispatcher");
  await expect(page.getByRole("link", { name: "Добавить товар вручную" })).toHaveAttribute("href", "/admin#admin-products");
  await expect(prompt(page)).toHaveCount(0);
  const context = page.getByRole("region", { name: "Сейчас в COB" });
  await expect(context.getByText(String(total), { exact: true })).toBeVisible();
  await fit(page, 320, 390, 1440);
});

test("черновик товара редактируется и отдельно подтверждается с безопасным повтором; ответы подменены", async ({ readyAgent: page }, info) => {
  const draft = {
    action: "createProduct", name: "Тестовый чай", price: "500", weight: "2", volume: "0.01",
    unit: "коробка", inside: "10", insideUnit: "пачка", available: false, token: "initial-product", expiresAt: expiry(),
  } satisfies AdminAgentDraft;
  const revised = { ...draft, price: "550.25", available: true, token: "revised-product" };
  const draftPosts: unknown[] = [];
  const confirmPosts: unknown[] = [];
  const draftGate = Promise.withResolvers<void>();
  const confirmGate = Promise.withResolvers<void>();
  await page.route("**/api/admin/agent/draft", async route => {
    const body = route.request().postDataJSON();
    draftPosts.push(body);
    if (!body.correction) await draftGate.promise;
    await route.fulfill({ json: success<AdminAgentDraftResponse>({ kind: "draft", draft: body.correction ? revised : draft }) });
  });
  await page.route("**/api/admin/agent/confirm", async route => {
    confirmPosts.push(route.request().postDataJSON());
    if (confirmPosts.length === 1) {
      await confirmGate.promise;
      await route.abort("failed");
    } else {
      await route.fulfill({ json: success<AdminAgentMutation>({ action: "createProduct", id: "synthetic-item", name: revised.name, available: true }) });
    }
  });
  try {
    await expect(button(page, "Подготовить черновик")).toBeDisabled();
    await button(page, "Пример товара").click();
    await expect(prompt(page)).toBeFocused();
    await expect(prompt(page)).toHaveValue(/500 ₽/);
    expect(draftPosts).toHaveLength(0);
    await expect(page.getByText("Текст запроса отправляется выбранному провайдеру.", { exact: false })).toBeVisible();
    await button(page, "Подготовить черновик").press("Enter");
    await expect(button(page, "Готовим черновик…")).toBeDisabled();
    draftGate.resolve();
    await expect(heading(page, "Черновик товара")).toBeFocused();
    await expect(page.getByText("500 ₽", { exact: true })).toBeVisible();
    await expect(page.getByText("Скрыт с витрины", { exact: true })).toBeVisible();
    expect(confirmPosts).toHaveLength(0);
    await button(page, "Изменить поля").press("Enter");
    await expect(heading(page, "Правка черновика")).toBeFocused();
    await expect(button(page, "Подтвердить и создать товар")).toHaveCount(0);
    await fit(page, 1440, 390, 320);
    await page.getByLabel("Цена, ₽", { exact: true }).fill("12,345");
    await button(page, "Проверить правки").press("Enter");
    await expect(page.getByLabel("Цена, ₽", { exact: true })).toBeFocused();
    expect(draftPosts).toHaveLength(1);
    await page.getByLabel("Цена, ₽", { exact: true }).fill("550,25");
    await page.getByLabel("Показать товар на витрине после создания").check();
    await button(page, "Проверить правки").press("Enter");
    await expect(heading(page, "Черновик товара")).toBeFocused();
    await expect(page.getByText("550,25 ₽", { exact: true })).toBeVisible();
    await expect(page.getByText("На витрине", { exact: true })).toBeVisible();
    expect(confirmPosts).toHaveLength(0);
    expect(draftPosts[1]).toEqual({
      correction: { token: draft.token, fields: {
        name: draft.name, price: "550,25", weight: draft.weight, volume: draft.volume,
        unit: draft.unit, inside: draft.inside, insideUnit: draft.insideUnit, available: true,
      } },
    });
    await checkAccessibility(page);
    await page.screenshot({ path: info.outputPath("agent-product-320.png"), fullPage: true });
    await button(page, "Подтвердить и создать товар").evaluate(element => {
      const control = element as HTMLButtonElement;
      control.click();
      control.click();
    });
    await expect(button(page, "Создаём…")).toBeDisabled();
    await expect.poll(() => confirmPosts.length).toBe(1);
    confirmGate.resolve();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Возможно, запись уже создана.");
    await expect(button(page, "Изменить поля")).toHaveCount(0);
    await button(page, "Повторить подтверждение").press("Enter");
    await expect(heading(page, "Товар сохранён")).toBeFocused();
    await expect(page.getByText("Тестовый чай", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Открыть каталог", exact: true })).toHaveAttribute("href", "/admin#admin-products");
    expect(confirmPosts).toEqual([{ token: revised.token }, { token: revised.token }]);
    await button(page, "Новый запрос").press("Enter");
    await expect(prompt(page)).toBeFocused();
    await expect(prompt(page)).toHaveValue("");
  } finally {
    draftGate.resolve();
    confirmGate.resolve();
  }
});

test("уточнение запроса и предпросмотр/подтверждение рейса по Якутску; ответы подменены", async ({ readyAgent: page, adminDb }, info) => {
  const { rows: [direction] } = await adminDb.$client.query("SELECT id, name, district FROM directions WHERE active AND name = $1", ["Чокурдах"]);
  const draft = {
    action: "createFlight", direction, date: addDays(yakutskDate(new Date()), 28), time: "10:00", token: "initial-flight", expiresAt: expiry(),
  } satisfies AdminAgentDraft;
  const revised = { ...draft, time: "14:30", token: "revised-flight" };
  const requests: unknown[] = [];
  await page.route("**/api/admin/agent/draft", async route => {
    const body = route.request().postDataJSON();
    const data: AdminAgentDraftResponse = body.correction ? { kind: "draft", draft: revised }
      : body.prompt === "Создай рейс"
        ? { kind: "question", message: "Уточните пункт назначения, дату и время.", missing: ["directionId", "date", "time"] }
        : { kind: "draft", draft };
    await route.fulfill({ json: success(data) });
  });
  await page.route("**/api/admin/agent/confirm", async route => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({ json: success<AdminAgentMutation>({
      action: "createFlight", id: "synthetic-flight", directionId: direction.id, departureAt: departureAt(revised.date, revised.time).toISOString(),
    }) });
  });
  await prompt(page).fill("Создай рейс");
  await button(page, "Подготовить черновик").click();
  await expect(heading(page, "Нужно уточнение")).toBeFocused();
  await button(page, "Дополнить запрос").click();
  await expect(prompt(page)).toBeFocused();
  await expect(prompt(page)).toHaveValue("Создай рейс");
  await button(page, "Пример рейса").click();
  await expect(prompt(page)).toHaveValue(/Чокурдах.*10:00 по Якутску/);
  await button(page, "Подготовить черновик").click();
  await expect(heading(page, "Черновик рейса")).toBeFocused();
  await expect(page.getByText("Отправление по Якутску", { exact: true })).toBeVisible();
  await button(page, "Изменить поля").press("Enter");
  await fit(page, 320, 390, 1440);
  await page.getByLabel("Время по Якутску", { exact: true }).fill("14:30");
  await button(page, "Проверить правки").press("Enter");
  await expect(heading(page, "Черновик рейса")).toBeFocused();
  const preview = page.getByRole("region", { name: "Черновик рейса" });
  await expect(preview.getByText("Чокурдах", { exact: true })).toBeVisible();
  await expect(preview.locator("time").first()).toContainText("14:30");
  expect(requests).toHaveLength(0);
  await checkAccessibility(page);
  await page.screenshot({ path: info.outputPath("agent-flight-1440.png"), fullPage: true });
  await button(page, "Подтвердить и создать рейс").press("Enter");
  await expect(heading(page, "Рейс создан")).toBeFocused();
  await expect(page.getByRole("link", { name: "Открыть расписание", exact: true })).toHaveAttribute("href", "/dispatcher");
  expect(requests).toEqual([{ token: revised.token }]);
});
