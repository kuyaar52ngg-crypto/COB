import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { getDb, rateLimits } from "@/db";
import { POST } from "@/app/api/admin/ai/route";
import { getAISettings, runAI, type AIInput, type AIMessage } from "@/server/ai";
import { eq } from "drizzle-orm";
import { aiProviderCredentials, aiSettings } from "@/server/ai/schema";
import { sealCredential } from "@/server/ai/vault";

const viewer = vi.hoisted(() => ({ role: "admin" }));
vi.mock("@/auth", () => ({ auth: async () => viewer.role ? { user: { id: "test", role: viewer.role } } : null }));

const origin = "http://localhost";
const token = "fixture-token-no-access";
const provider = "openrouter";
const list = { action: "models", provider };
const save = { action: "save", provider, textModel: "provider/chat:free", visionModel: "provider/photos", revision: 0 };
const enable = { action: "enable", revision: 1, acceptCharges: true };
const prompt: AIMessage[] = [{ role: "user", content: "График рейсов" }];
const photo = "data:image/jpeg;base64,/9j/2Q==";
const cargo = (url: string): AIMessage[] => [{ role: "user", content: [
  { type: "text", text: "13 кг" }, { type: "image_url", image_url: { url } },
] }];
const router = (id: string, image = false) => ({
  id, architecture: { input_modalities: image ? ["image", "text"] : ["text"], output_modalities: ["text"] },
});
const catalog = () => Response.json({ data: [
  router("provider/chat:free"), router("provider/photos", true), router("openrouter/auto"), router("invalid"),
] });
const post = (payload: object, source = origin) => POST(new Request(origin + "/api/admin/ai", {
  method: "POST", headers: { origin: source, "content-type": "application/json" }, body: JSON.stringify(payload),
}));

beforeEach(async () => {
  viewer.role = "admin";
  await getDb().delete(rateLimits);
  await getDb().update(aiProviderCredentials).set({ sealed: null });
  await getDb().update(aiProviderCredentials).set({ sealed: sealCredential("openrouter", token) })
    .where(eq(aiProviderCredentials.provider, "openrouter"));
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => catalog());
  await getDb().update(aiSettings).set({
    provider: "openrouter", enabled: false, revision: 0, textModel: null, visionModel: null,
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it("запрещает внешние запросы по умолчанию, закрывает каталог и изменения от чужих ролей", async () => {
  expect(await getAISettings()).toMatchObject({ enabled: false, configured: true });
  await expect(runAI({ purpose: "staff", messages: prompt })).rejects.toMatchObject({ code: "DISABLED" });
  for (const role of ["", "customer", "dispatcher"]) {
    viewer.role = role;
    for (const payload of [list, save, enable, { action: "disable", revision: 0 },
      { action: "setKey", provider, revision: 0, key: token },
      { action: "deleteKey", provider, revision: 0, confirmDelete: true }]) {
      const response = await post(payload);
      expect(response.status).toBe(403);
      expect(response.headers.get("cache-control")).toContain("no-store");
    }
  }
  viewer.role = "admin";
  expect((await post(save, "https://example.invalid")).status).toBe(403);
  expect((await post({ ...list, endpoint: "https://example.invalid" })).status).toBe(422);
  expect((await post({ ...list, key: token })).status).toBe(422);
  expect((await post({ ...list, provider: "custom" })).status).toBe(422);
  expect((await post({ ...save, textModel: "x".repeat(4096) })).status).toBe(413);
  expect(fetch).not.toHaveBeenCalled();
});

it("проверяет модели по серверному ключу, хранит только выбор, требует отдельное согласие", async () => {
  const response = await post(list);
  expect(await response.json()).toEqual({ general: false, models: [
    { id: save.textModel, vision: false }, { id: save.visionModel, vision: true },
  ] });
  expect(fetch).toHaveBeenCalledWith("https://openrouter.ai/api/v1/models/user", expect.objectContaining({
    headers: expect.objectContaining({ Authorization: "Bearer " + token }), redirect: "error", cache: "no-store",
  }));
  expect((await post({ ...save, textModel: "other/model" })).status).toBe(422);
  expect((await post({ ...save, visionModel: save.textModel })).status).toBe(422);
  expect((await post({ ...save, enabled: true })).status).toBe(422);
  const saved = await post(save);
  expect(await saved.json()).toEqual({ settings: {
    provider, textModel: save.textModel, visionModel: save.visionModel, enabled: false, revision: 1,
  } });
  expect(JSON.stringify(await getDb().select().from(aiSettings))).not.toContain(token);
  expect((await post(save)).status).toBe(409);
  expect((await post({ action: "enable", revision: 1 })).status).toBe(422);
  expect((await post(enable)).status).toBe(200);
  expect((await getAISettings()).enabled).toBe(true);
  expect((await post({ ...save, revision: 2, visionModel: null })).status).toBe(200);
  expect((await getAISettings()).enabled).toBe(false);
  expect(vi.mocked(fetch).mock.calls.every(([, init]) => init?.method === "GET")).toBe(true);
});

it("не запрашивает резервный каталог при отказе в доступе, не отражает ответы или ключи", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(new Response(token, { status: 401 }));
  const response = await post(list);
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain(token);
  expect(fetch).toHaveBeenCalledTimes(1);
  vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(Response.json({ data: { limit: 0 } }));
  expect(await (await post(list)).json()).toMatchObject({ general: true });
  expect(vi.mocked(fetch).mock.calls.slice(-2).map(([url]) => url)).toEqual([
    "https://openrouter.ai/api/v1/key", "https://openrouter.ai/api/v1/models",
  ]);
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ data: [router("customer/" + token)] }));
  expect((await post(list)).status).toBe(503);
});

it("отправляет только в выбранные модели и позволяет выключить AI при пропаже ключа", async () => {
  await post(save);
  await post(enable);
  const calls = vi.mocked(fetch).mockClear();
  calls.mockImplementation(async () => Response.json({ choices: [{ finish_reason: "stop", message: { content: "Готово" } }] }));
  expect(await runAI({ purpose: "staff", messages: prompt })).toBe("Готово");
  expect(await runAI({ purpose: "cargo", messages: cargo(photo) })).toBe("Готово");
  const bodies = calls.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
  expect(bodies[0]).toMatchObject({ model: save.textModel, messages: prompt,
    provider: { allow_fallbacks: false, data_collection: "deny", max_price: { prompt: 0, completion: 0 } } });
  expect(bodies[1]).toMatchObject({ model: save.visionModel, messages: cargo(photo) });
  expect(JSON.stringify(bodies)).not.toContain(token);
  await getDb().update(aiProviderCredentials).set({ sealed: null }).where(eq(aiProviderCredentials.provider, "openrouter"));
  vi.stubEnv("OPENROUTER_API_KEY", "fixture-legacy-env-ignored");
  await expect(runAI({ purpose: "staff", messages: prompt })).rejects.toMatchObject({ code: "UNCONFIGURED" });
  expect((await post({ action: "disable", revision: 2 })).status).toBe(200);
  expect((await getAISettings()).enabled).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("OpenAI: фильтрует нетекстовые продукты, использует Responses без сохранения", async () => {
  await getDb().update(aiProviderCredentials).set({ sealed: sealCredential("openai", token) })
    .where(eq(aiProviderCredentials.provider, "openai"));
  const model = "gpt-4.1-mini";
  vi.mocked(fetch).mockImplementation(async () => Response.json({ data: [
    { id: model }, { id: "gpt-image-1" }, { id: "text-embedding-3-small" },
  ] }));
  expect(await (await post({ ...list, provider: "openai" })).json()).toEqual({
    models: [{ id: model, vision: true }], general: false,
  });
  expect((await post({ ...save, provider: "openai", textModel: null, visionModel: model })).status).toBe(200);
  expect((await post(enable)).status).toBe(200);
  await expect(runAI({ purpose: "staff", messages: prompt })).rejects.toMatchObject({ code: "UNCONFIGURED" });
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ status: "completed", output: [
    { type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: "Ответ" }] },
  ] }));
  expect(await runAI({ purpose: "cargo", messages: cargo(photo) })).toBe("Ответ");
  const [url, init] = vi.mocked(fetch).mock.calls.at(-1)!;
  expect(url).toBe("https://api.openai.com/v1/responses");
  expect(JSON.parse(String(init?.body))).toMatchObject({ model, store: false, input: [
    { role: "user", content: [{ type: "input_text", text: "13 кг" }, { type: "input_image", image_url: photo }] },
  ] });
});

it("отклоняет ссылки, лишние данные, обрезанные ответы и ошибки модели без повторных запросов", async () => {
  await post(save);
  await post(enable);
  const calls = vi.mocked(fetch).mockClear();
  for (const messages of [cargo("https://example.invalid/photo.jpg"), cargo("data:image/jpeg;base64,YWJj"), prompt]) {
    await expect(runAI({ purpose: "cargo", messages })).rejects.toMatchObject({ code: "INVALID_INPUT" });
  }
  await expect(runAI({ purpose: "staff", messages: cargo(photo) })).rejects.toMatchObject({ code: "INVALID_INPUT" });
  await expect(runAI({ purpose: "staff", messages: Array(17).fill(prompt[0]) })).rejects.toMatchObject({ code: "INVALID_INPUT" });
  await expect(runAI({ purpose: "staff", messages: prompt, signal: AbortSignal.abort() })).rejects.toMatchObject({ code: "UNAVAILABLE" });
  expect(calls).not.toHaveBeenCalled();
  calls.mockResolvedValueOnce(Response.json({ choices: [{ finish_reason: "length", message: { content: "Нет" } }] }))
    .mockResolvedValueOnce(new Response("x".repeat(100_000)))
    .mockRejectedValueOnce(new Error(token));
  for (let i = 0; i < 3; i++) {
    await expect(runAI({ purpose: "staff", messages: prompt })).rejects.toMatchObject({ code: "UNAVAILABLE", message: "AI недоступен." });
  }
  expect(calls).toHaveBeenCalledTimes(3);
});

it("сохраняет, заменяет и удаляет только шифртекст, после смены ключа отключает запросы", async () => {
  await post(save);
  await post(enable);
  const calls = vi.mocked(fetch).mockClear();
  const newKey = "unit-only.new_provider~secret";
  const keyChange = { action: "setKey", provider, revision: 2, key: newKey };

  expect((await post({ ...keyChange, key: "broken\r\nheader-long-enough" })).status).toBe(422);
  for (const invalidKey of ['test-only-quote"token', 'test-only-backslash\\token']) {
    expect((await post({ ...keyChange, key: invalidKey })).status).toBe(422);
  }
  expect((await post({ ...keyChange, revision: 1 })).status).toBe(409);
  const [response, other] = await Promise.all([post(keyChange), post(keyChange)]);
  expect([response.status, other.status].sort()).toEqual([200, 409]);
  const updated = response.ok ? response : other;
  expect(updated.headers.get("cache-control")).toContain("no-store");
  const body = await updated.text();
  expect(body).not.toContain(newKey);
  expect(JSON.parse(body)).toMatchObject({ settings: { enabled: false, revision: 3 }, configured: true });
  const [slot] = await getDb().select().from(aiProviderCredentials).where(eq(aiProviderCredentials.provider, provider));
  expect(slot.sealed).toMatch(/^v1\./);
  expect(slot.sealed).not.toContain(newKey);
  expect(calls).not.toHaveBeenCalled();
  await expect(runAI({ purpose: "admin", messages: prompt })).rejects.toMatchObject({ code: "DISABLED" });

  expect((await post({ ...enable, revision: 3 })).status).toBe(200);
  calls.mockResolvedValueOnce(Response.json({ choices: [{ finish_reason: "stop", message: { content: "Готово" } }] }));
  expect(await runAI({ purpose: "admin", messages: prompt })).toBe("Готово");
  expect(calls.mock.lastCall?.[1]?.headers).toMatchObject({ Authorization: "Bearer " + newKey });
  expect(JSON.stringify(calls.mock.lastCall?.[1]?.body)).not.toContain(newKey);
  calls.mockClear();
  const attempts: AIInput[] = [
    { purpose: "admin", messages: [{ role: "user", content: newKey }] },
    { purpose: "staff", messages: [{ role: "assistant", content: [{ type: "text", text: "Текст " + newKey }] }, ...prompt] },
    { purpose: "cargo", messages: [{ role: "user", content: [
      { type: "text", text: "13 кг, ключ " + newKey },
      { type: "image_url", image_url: { url: photo } },
    ] }] },
  ];
  for (const attempt of attempts) {
    await expect(runAI(attempt)).rejects.toMatchObject({ code: "INVALID_INPUT", message: "AI недоступен." });
  }
  expect(calls).not.toHaveBeenCalled();
  const safePrompt = [{ role: "user" as const, content: 'Создай "Рейс № 3".\nПометка: 13 кг.' }];
  calls.mockResolvedValueOnce(Response.json({ choices: [{ finish_reason: "stop", message: { content: "Готово" } }] }));
  expect(await runAI({ purpose: "admin", messages: safePrompt })).toBe("Готово");
  expect(JSON.parse(String(calls.mock.lastCall?.[1]?.body))).toMatchObject({ messages: safePrompt });
  calls.mockClear();

  const remove = { action: "deleteKey", provider, revision: 4 };
  expect((await post(remove)).status).toBe(422);
  expect((await post({ ...remove, confirmDelete: true })).status).toBe(200);
  expect(await getAISettings()).toMatchObject({ enabled: false, configured: false });
  expect((await post(list)).status).toBe(503);
  expect(calls).not.toHaveBeenCalled();
  expect((await getDb().select().from(aiProviderCredentials).where(eq(aiProviderCredentials.provider, provider)))[0].sealed)
    .toBeNull();
});

it("повреждение или смена секрета блокирует запросы, откат записи не меняет настройки", async () => {
  await post(save);
  await post(enable);
  const calls = vi.mocked(fetch).mockClear();
  const seedKey = process.env.AUTH_SECRET;
  vi.stubEnv("AUTH_SECRET", "new-test-encryption-secret-for-key-rotation");
  expect(await getAISettings()).toMatchObject({ configured: false, enabled: true });
  await expect(runAI({ purpose: "staff", messages: prompt })).rejects.toMatchObject({ code: "UNCONFIGURED" });
  expect(calls).not.toHaveBeenCalled();
  vi.stubEnv("AUTH_SECRET", "");
  expect((await post({ action: "setKey", provider, revision: 2, key: token })).status).toBe(503);
  vi.stubEnv("AUTH_SECRET", seedKey);
  // Simulate an incompletely provisioned vault in this isolated owner connection only.
  await getDb().delete(aiProviderCredentials).where(eq(aiProviderCredentials.provider, provider));
  try {
    expect((await post({ action: "setKey", provider, revision: 2, key: token })).status).toBe(503);
    expect(await getAISettings()).toMatchObject({ enabled: true, configured: false });
    expect(calls).not.toHaveBeenCalled();
  } finally {
    await getDb().insert(aiProviderCredentials).values({ provider });
  }
});
