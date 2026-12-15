import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { directions, flights, getDb, products } from "@/db";
import { POST as propose } from "@/app/api/admin/agent/draft/route";
import { POST as confirm } from "@/app/api/admin/agent/confirm/route";
import { POST as manualFlight } from "@/app/api/dispatcher/flights/route";
import { addDays, departureAt, weekStart, yakutskDate } from "@/lib/format";
import type { AdminAgentDraftResponse, AdminAgentMutation } from "@/lib/admin-agent";
import type { Result } from "@/lib/contracts";
import type { UserRole } from "@/lib/roles";
import { AIUnavailableError } from "@/server/ai";
import { request } from "../order/fixture";

const stubs = vi.hoisted(() => ({
  user: { id: "", role: "admin" as UserRole | null },
  run: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: async () => stubs.user.role ? { user: stubs.user } : null }));
vi.mock("@/server/ai", async importOriginal => ({
  ...await importOriginal<typeof import("@/server/ai")>(), runAI: stubs.run,
}));

const sendDraft = (body: unknown, headers = {}) => propose(request("admin/agent/draft", body, headers));
const sendConfirm = (body: unknown, headers = {}) => confirm(request("admin/agent/confirm", body, headers));
const instructions = "Добавь «Тестовая крупа». Коробка, внутри 10 пачек. Цена 59,90 ₽, масса 2 кг, объём 0,015 м³.";
const rawProduct = {
  action: "createProduct", name: "Тестовая крупа", price: "59.90", weight: "2.0", volume: "0.015",
  unit: "коробка", inside: "10", insideUnit: "пачка", available: true, // No explicit permission to show it.
} as const;

async function unwrap<T>(response: Response): Promise<T> {
  const result: Result<T> = await response.json();
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.data;
}

async function draft(body: object) {
  const response = await sendDraft(body);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  const data = await unwrap<AdminAgentDraftResponse>(response);
  if (data.kind !== "draft") throw new Error(JSON.stringify(data));
  return data.draft;
}

beforeEach(() => {
  stubs.user.id = randomUUID();
  stubs.user.role = "admin";
  stubs.run.mockReset();
});
afterEach(() => vi.restoreAllMocks());

test("защищает черновик и подтверждение сессией администратора, сайтом и строгой схемой", async () => {
  for (const [role, code] of [[null, 401], ["customer", 403], ["dispatcher", 403]] as const) {
    stubs.user.role = role;
    expect((await sendDraft({ prompt: instructions })).status).toBe(code);
    expect((await sendConfirm({ token: "something" })).status).toBe(code);
  }
  stubs.user.role = "admin";
  expect((await sendDraft({ prompt: instructions }, { origin: "https://example.invalid" })).status).toBe(403);
  expect((await sendConfirm({ token: "something" }, { origin: "" })).status).toBe(403);
  for (const body of [{ prompt: "X".repeat(1201) }, { prompt: instructions, extra: true }, { prompt: "ключ: secret" }]) {
    expect((await sendDraft(body)).status).toBe(422);
  }
  expect((await sendConfirm({ token: "garbage", force: true })).status).toBe(422);
  expect(stubs.run).not.toHaveBeenCalled();
});

test("ответ модели не выполняется, отсутствующие и выдуманные поля не доходят до черновика", async () => {
  const initialRows = await getDb().$count(products);
  stubs.run.mockResolvedValueOnce("provider output must not leak")
    .mockResolvedValueOnce(JSON.stringify({ ...rawProduct, tool_calls: [{ name: "create" }] }))
    .mockResolvedValueOnce(JSON.stringify({ ...rawProduct, price: "489", volume: undefined }))
    .mockResolvedValueOnce(JSON.stringify({ action: "unsupported" }));
  for (let n = 0; n < 2; n++) {
    const reply = await sendDraft({ prompt: instructions });
    expect(reply.status).toBe(503);
    const error = (await reply.json()).error;
    expect(error.code).toBe("AI_INVALID_OUTPUT");
    expect(JSON.stringify(error)).not.toMatch(/provider output|tool_calls/);
  }
  const missing = await unwrap<AdminAgentDraftResponse>(await sendDraft({ prompt: instructions }));
  expect(missing).toMatchObject({ kind: "question", missing: expect.arrayContaining(["price", "volume"]) });
  const unsupported = await unwrap<AdminAgentDraftResponse>(await sendDraft({ prompt: "Удали существующий товар." }));
  expect(unsupported).toMatchObject({ kind: "question", missing: [] });
  expect(await getDb().$count(products)).toBe(initialRows);
  const called = stubs.run.mock.calls[0][0];
  expect(called.purpose).toBe("admin");
  expect(called.messages[1]).toEqual({ role: "user", content: instructions });
  expect(JSON.stringify(called.messages)).not.toMatch(/@example.invalid|demo1|tracking|password_hash/);
});

test("провайдер обязан быть доступен; ответ и сообщение ошибки не выдаются за работающий ИИ", async () => {
  for (const [cause, code] of [
    [new AIUnavailableError("DISABLED"), "AI_DISABLED"],
    [new AIUnavailableError("UNCONFIGURED"), "AI_UNCONFIGURED"],
    [new Error("private raw failure"), "AI_UNAVAILABLE"],
  ] as const) {
    stubs.run.mockRejectedValueOnce(cause);
    const response = await sendDraft({ prompt: instructions });
    expect(response.status).toBe(503);
    const error = (await response.json()).error;
    expect(error.code).toBe(code);
    expect(JSON.stringify(error)).not.toContain("private raw failure");
  }
});

test("редактирование не обращается к ИИ; два подтверждения дают одну запись и один результат", async () => {
  stubs.run.mockResolvedValue(JSON.stringify(rawProduct));
  const before = await getDb().$count(products);
  const initial = await draft({ prompt: instructions });
  if (initial.action !== "createProduct") throw new Error("Wrong draft type");
  const { token, expiresAt, action, ...fields } = initial;
  expect(action).toBe("createProduct");
  expect(fields).toMatchObject({ price: "59.9", weight: "2", volume: "0.015", inside: "10", available: false });
  expect(await getDb().$count(products)).toBe(before);
  const invalid = await sendDraft({ correction: { token, fields: { ...fields, volume: "-1" } } });
  expect(invalid.status).toBe(422);
  const changed = await draft({ correction: { token, fields: { ...fields, price: "62,15", available: true } } });
  expect(changed).toMatchObject({ expiresAt, price: "62.15", available: true });
  expect(changed.token).not.toBe(token);
  expect(stubs.run).toHaveBeenCalledTimes(1);

  const knownAdmin = stubs.user.id;
  stubs.user.id = randomUUID();
  expect((await sendConfirm({ token: changed.token })).status).toBe(409);
  stubs.user.id = knownAdmin;
  const tampered = changed.token.slice(0, -1) + (changed.token.endsWith("0") ? "1" : "0");
  expect((await sendConfirm({ token: tampered })).status).toBe(409);
  expect(await getDb().$count(products)).toBe(before);
  const responses = await Promise.all([sendConfirm({ token: changed.token }), sendConfirm({ token: changed.token })]);
  expect(responses.map(r => r.status)).toEqual([200, 200]);
  const a = await unwrap<AdminAgentMutation>(responses[0]);
  expect(await unwrap<AdminAgentMutation>(responses[1])).toEqual(a);
  expect(a).toMatchObject({ action: "createProduct", name: rawProduct.name, available: true });
  expect(await getDb().$count(products)).toBe(before + 1);
  expect(await getDb().select().from(products).where(eq(products.id, a.id))).toMatchObject([
    { priceKop: 6215, weightG: 2000, volumeCm3: 15000, available: true },
  ]);
  expect((await sendConfirm({ token })).status).toBe(409); // Cannot create or replace via the older preview.
  expect((await sendDraft({ correction: { token, fields: { ...fields, name: "Другой товар" } } })).status).toBe(409);
  vi.spyOn(Date, "now").mockReturnValue(new Date(expiresAt).getTime());
  expect((await sendConfirm({ token: changed.token })).status).toBe(409);
});

test("два отдельных черновика с тем же названием создают один товар; дубль замечается при новом запросе", async () => {
  const name = "Крупа Ёжик";
  stubs.run.mockResolvedValueOnce(JSON.stringify({ ...rawProduct, name })).mockResolvedValue(JSON.stringify({ ...rawProduct, name: "КРУПА  ЕЖИК" }));
  const a = await draft({ prompt: instructions.replace(rawProduct.name, name) });
  const b = await draft({ prompt: instructions.replace(rawProduct.name, "КРУПА  ЕЖИК") });
  const statuses = await Promise.all([sendConfirm({ token: a.token }), sendConfirm({ token: b.token })]);
  expect(statuses.map(r => r.status).sort()).toEqual([200, 409]);
  const blocked = await sendDraft({ prompt: instructions.replace(rawProduct.name, "КРУПА  ЕЖИК") });
  expect(blocked.status).toBe(409);
  expect((await blocked.json()).error.fields).toHaveProperty("name");
});

test("рейс использует часовой пояс Якутска и фактические настройки пункта; разные черновики не обходят лимит на неделю", async () => {
  const db = getDb();
  const [{ id, name }] = await db.insert(directions).values({
    name: "Морозная Пристань", district: "Тестовый", lat: 64, lng: 129,
  }).returning();
  const local = weekStart(addDays(yakutskDate(new Date()), 56));
  const input = { action: "createFlight", directionId: id, date: local, time: "01:30" };
  stubs.run.mockResolvedValue(JSON.stringify(input));
  const prompt = "Новый рейс в «" + name + "», " + local + " в 01:30 по Якутску.";
  const a = await draft({ prompt });
  const b = await draft({ prompt });
  expect(a).toMatchObject({ direction: { id, name }, time: "01:30" });
  expect(await db.$count(flights, eq(flights.directionId, id))).toBe(0);
  const replies = await Promise.all([sendConfirm({ token: a.token }), sendConfirm({ token: b.token })]);
  expect(replies.map(r => r.status).sort()).toEqual([200, 409]);
  const successful = await unwrap<AdminAgentMutation>(replies.find(r => r.ok)!);
  expect(successful).toMatchObject({ departureAt: departureAt(local, "01:30").toISOString() });
  expect(await db.$count(flights, eq(flights.directionId, id))).toBe(1);
  const again = await sendConfirm({ token: replies[0].ok ? a.token : b.token });
  expect(again.status).toBe(200);
  expect(await unwrap<AdminAgentMutation>(again)).toEqual(successful);

  // Обычный API диспетчера по-прежнему работает, не вызывая AI.
  stubs.user.role = "dispatcher";
  const manual = await manualFlight(request("dispatcher/flights", { directionId: id, date: addDays(local, 7), time: "08:00" }));
  expect(manual.status).toBe(200);
  stubs.user.role = "admin";
  const nextDate = addDays(local, 14);
  stubs.run.mockResolvedValueOnce(JSON.stringify({ ...input, date: nextDate }));
  const c = await draft({ prompt: prompt.replace(local, nextDate) });
  await db.update(directions).set({ active: false }).where(eq(directions.id, id));
  const closed = await sendConfirm({ token: c.token });
  expect(closed.status).toBe(409);
  expect(await db.$count(flights, eq(flights.directionId, id))).toBe(2);
});
