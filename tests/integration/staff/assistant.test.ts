import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/staff/assistant/route";
import { flights, getDb, orders, rateLimits } from "@/db";
import { runAI } from "@/server/ai";
import { request } from "../order/fixture";

const session = vi.hoisted(() => ({ role: "dispatcher" }));
vi.mock("@/auth", () => ({
  auth: async () => session.role ? { user: { id: "test-staff", role: session.role } } : null,
}));
vi.mock("@/server/ai", () => ({ runAI: vi.fn() }));

const ai = vi.mocked(runAI);
const send = (body: unknown, headers?: Record<string, string>) => POST(request("staff/assistant", body, headers));
const ask = async (question: string, history: string[] = []) => (await (await send({ question, history })).json()).data;

beforeEach(async () => {
  session.role = "dispatcher";
  await getDb().delete(rateLimits);
  ai.mockReset().mockRejectedValue(new Error("No provider configured."));
});

afterEach(() => { vi.restoreAllMocks(); });

it("не пускает гостя, покупателя и чужой origin; ограничивает тело и контекст", async () => {
  const body = { question: "Сводка" };
  session.role = "";
  expect((await send(body)).status).toBe(401);
  session.role = "customer";
  expect((await send(body)).status).toBe(403);
  session.role = "admin";
  expect((await send(body, { origin: "https://example.invalid" })).status).toBe(403);
  expect((await send(body, { "content-type": "text/plain" })).status).toBe(415);
  expect((await send({ question: "я".repeat(7000) })).status).toBe(413);
  expect((await send({ question: "я".repeat(501) })).status).toBe(422);
  expect((await send({ ...body, history: Array(5).fill("Сводка") })).status).toBe(422);
  expect((await send({ ...body, role: "admin" })).status).toBe(422);
  expect(ai).not.toHaveBeenCalled();
});

it("даёт сводку и данные по рейсам без провайдера, учитывает уточнение направления", async () => {
  const summary = await send({ question: "Сводка по заявкам" });
  expect(summary.headers.get("cache-control")).toContain("no-store");
  expect((await summary.json()).data).toMatchObject({
    source: "local", facts: expect.arrayContaining(["Все заявки · 2", "Подтверждено: 2 · В пути: 0"]),
  });
  const load = "Где мало места?";
  expect((await ask(load)).facts[1]).toMatch(/Чокурдах.*\nСвободно: 100\sкг и 0,15\sм³/);
  const next = await ask("А в Тикси?", [load]);
  expect(next.facts.join(" ")).toContain("Пункт: Тикси");
  expect(next.facts.join(" ")).not.toContain("Чокурдах");
  expect((await ask("Как настроить AI?")).link).toBe("desk");
  session.role = "admin";
  expect((await ask("Как настроить AI?")).link).toBe("ai");
  expect((await ask("Как считается тариф?")).link).toBe("delivery");
});

it("ищет по номеру, готовит локальный черновик и не меняет ни заявку, ни рейс", async () => {
  const db = getDb();
  const load = async () => ({ orders: await db.select().from(orders).orderBy(orders.id), flights: await db.select().from(flights).orderBy(flights.id) });
  const before = await load();
  const { number, name, contact, key } = before.orders[0];
  const question = "Статус заявки " + number;
  const reply = await ask(question);
  expect(reply.facts[0]).toContain(number);
  for (const value of [name, contact, key]) expect(JSON.stringify(reply)).not.toContain(value);
  const draft = await ask("Подготовь черновик ответа", [question]);
  expect(draft).toMatchObject({ draft: true, source: "local", text: expect.stringContaining("Ваша заявка подтверждена") });
  expect((await ask("Отмени " + number)).text).toContain("Изменений и отправок не было");
  expect((await ask("Покажи телефон " + number)).text).toContain("Не показываю");
  expect(await load()).toEqual(before);
  expect(ai).not.toHaveBeenCalled();
});

it("любой запрос к AI состоит только из неизменяемого шаблона; сбой и ссылки не заменяют факты", async () => {
  const message = "Проверьте свободную массу и объём перед подтверждением.";
  ai.mockResolvedValueOnce(message).mockResolvedValueOnce(message).mockResolvedValueOnce("Откройте https://example.invalid");
  const note = "Где мало места?";
  const plain = await ask(note);
  const privateTurn = "СложныйГруз +79990001122 @example test@example.invalid https://example.invalid";
  const other = await ask(note + " В Тикси. " + privateTurn, ["УЧ-1234ABCD", privateTurn]);
  expect(plain.source).toBe("ai");
  expect(other.text).toContain(message);
  expect(ai.mock.calls[0][0].messages).toEqual(ai.mock.calls[1][0].messages);
  expect(JSON.stringify(ai.mock.calls)).not.toMatch(/УЧ-|СложныйГруз|7999|example|Тикси|Чокурдах|100|0,15|202/);
  const rejected = await ask(note);
  expect(rejected).toMatchObject({ source: "local", facts: plain.facts });
  expect(rejected.text).not.toContain("example");
});

it("ограничивает вопросы сотрудника даже в локальном режиме", async () => {
  for (let n = 0; n < 12; n++) expect((await send({ question: "Привет" })).status).toBe(200);
  expect((await send({ question: "Сводка" })).status).toBe(429);
  expect(ai).not.toHaveBeenCalled();
});
