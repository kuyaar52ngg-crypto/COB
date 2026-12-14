import { jar } from "./cookie";
import "../order/session";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { POST as estimate } from "@/app/api/cargo/estimate/route";
import { POST as quote } from "@/app/api/quote/route";
import { POST as book } from "@/app/api/orders/route";
import { directions, flights, getDb, orders, rateLimits } from "@/db";
import type { CargoEstimate, Cart } from "@/lib/contracts";
import { MAX_PHOTO_BYTES } from "@/lib/order/cargo";
import { runAI } from "@/server/ai";
import { cart, customer, request } from "../order/fixture";

vi.mock("@/server/ai", () => ({ runAI: vi.fn() }));
const ai = vi.mocked(runAI);
const origin = "http://localhost:3000";

function photo(body: Uint8Array, headers: Record<string, string> = {}) {
  return estimate(new Request(origin + "/api/cargo/estimate", {
    method: "POST", body: new Uint8Array(body),
    headers: { origin, "x-cargo-consent": "1", "x-cargo-weight-kg": "13,00", "content-type": "image/jpeg", ...headers },
  }));
}

const sample = await sharp({ create: { width: 1024, height: 768, channels: 3, background: "#eee" } })
  .withExif({ IFD0: { Artist: "PRIVATE-NAME" } }).jpeg().toBuffer();

beforeEach(async () => {
  ai.mockReset();
  jar.clear();
  await getDb().delete(rateLimits);
});
afterEach(() => vi.restoreAllMocks());

test("вес без фото: подставленный объём игнорируется и урок 13 кг → 0,1 м³ сохраняется", async () => {
  const line = { kind: "custom", name: "Коробка", quantity: 1, weightKg: "13" };
  const ask = async (item: object) => (await (await quote(request("quote", {
    ...cart, items: [...cart.items.slice(0, 2), item],
  }))).json()).data;
  const base = await ask(line);
  expect(base.totals).toMatchObject({ weightG: 40_000, volumeCm3: 200_000, totalKop: 908_000 });
  expect(await ask({ ...line, volumeM3: "0.000001" })).toEqual(base);
  expect(await ask({ ...line, volumeM3: "12" })).toEqual(base);
  expect(ai).not.toHaveBeenCalled();
});

test("провайдер видит только уменьшенный JPEG без EXIF и канонический вес", async () => {
  ai.mockResolvedValueOnce('{"volumeLitres":120}');
  const result = await photo(sample);
  expect(result.status).toBe(200);
  expect(result.headers.get("cache-control")).toContain("no-store");
  const json = await result.json();
  expect(json).toMatchObject({ ok: true, data: { volumeCm3: 120_000, proof: expect.stringMatching(/^[a-f0-9]{64}$/) } });
  expect(JSON.stringify(json)).not.toMatch(/base64|PRIVATE-NAME|image_url/);
  const input = ai.mock.calls[0][0];
  expect(input.purpose).toBe("cargo");
  const content = input.messages[1].content;
  if (typeof content === "string" || content[1]?.type !== "image_url") throw new Error("Нет очищенного изображения.");
  expect(content[0]).toEqual({ type: "text", text: "Вес одной упаковки: 13 кг." });
  const image = content[1].image_url.url;
  expect(image).toMatch(/^data:image\/jpeg;base64,/);
  const meta = await sharp(Buffer.from(image.split(",")[1], "base64")).metadata();
  expect(meta).toMatchObject({ width: 768, height: 576, format: "jpeg" });
  expect(meta.exif).toBeUndefined();
});

test("подпись проверяет браузер, срок, вес и объём при расчёте и при подтверждении", async () => {
  ai.mockResolvedValueOnce('{"volumeLitres":120}');
  const data: CargoEstimate = (await (await photo(sample)).json()).data;
  const line = { kind: "custom" as const, name: "Коробка", quantity: 2, weightKg: "13", estimate: data };
  const source = { directionId: cart.directionId, items: [line] };
  const ask = (item: object) => quote(request("quote", { ...source, items: [item] }));
  const good = (await (await ask(line)).json()).data;
  expect(good.totals).toMatchObject({ volumeCm3: 240_000, shippingKop: 600_000 });
  const changed = { ...line, estimate: { ...data, volumeCm3: 1000 } };
  expect((await ask(changed)).status).toBe(422);
  expect((await ask({ ...line, weightKg: "12" })).status).toBe(422);
  const count = await getDb().$count(orders);
  const bad = await book(request("orders", customer(good.offer, { ...source, items: [changed] })));
  expect(bad.status).toBe(422);
  expect(await getDb().$count(orders)).toBe(count);
  const [key, session] = [...jar][0];
  jar.set(key, "0".repeat(64));
  expect((await ask(line)).status).toBe(422);
  jar.set(key, session);
  vi.spyOn(Date, "now").mockReturnValue(data.expiresAt);
  expect((await ask(line)).status).toBe(422);
});

test("плотный груз: минимальный резерв по весу, полный рейс и повтор без дубля", async () => {
  ai.mockResolvedValueOnce('{"volumeLitres":1}');
  const result = await photo(sample, { "x-cargo-weight-kg": "4000" });
  const { data } = await result.json();
  expect(data.volumeCm3).toBe(16_000_000);
  const db = getDb();
  const route = (await db.select().from(directions)).find(d => d.active && d.id !== cart.directionId)!;
  const source: Cart = { directionId: route.id, items: [
    { kind: "custom", name: "Плотный груз", quantity: 1, weightKg: "4000", estimate: data },
  ] };
  const priced = (await (await quote(request("quote", source))).json()).data;
  expect(priced.totals).toMatchObject({ weightG: 4_000_000, volumeCm3: 16_000_000 });
  const payload = customer(priced.offer, source);
  const first = await book(request("orders", payload));
  expect(first.status).toBe(201);
  const [flight] = await db.select().from(flights).where(eq(flights.id, priced.flight.id));
  expect(flight).toMatchObject({ remainingG: 0, remainingCm3: 0 });
  jar.clear();
  const replay = await book(request("orders", payload));
  expect(replay.status).toBe(200);
  expect(await replay.json()).toEqual(await first.json());
  expect(await db.$count(orders, eq(orders.key, payload.key))).toBe(1);
});

test("чужой источник, отсутствие согласия, подмена MIME, некорректный вес, декодирование и лимит", async () => {
  expect((await photo(sample, { origin: "https://third-party.invalid" })).status).toBe(403);
  expect((await photo(sample, { "x-cargo-consent": "" })).status).toBe(403);
  expect((await photo(sample, { "x-cargo-weight-kg": "0" })).status).toBe(422);
  expect((await photo(sample, { "content-type": "text/plain" })).status).toBe(415);
  expect((await photo(sample, { "content-type": "image/png" })).status).toBe(422);
  expect((await photo(Buffer.from("<svg/>"))).status).toBe(422);
  expect((await photo(sample.subarray(0, 12))).status).toBe(422);
  expect((await photo(sample, { "content-length": String(MAX_PHOTO_BYTES + 1) })).status).toBe(413);
  expect((await photo(new Uint8Array(MAX_PHOTO_BYTES + 1))).status).toBe(413);
  expect((await photo(sample)).status).toBe(429);
  expect(ai).not.toHaveBeenCalled();
});

test("неопределённый ответ и сбой модели не превращаются в подписанную оценку", async () => {
  ai.mockResolvedValueOnce('{"volumeLitres":null}')
    .mockResolvedValueOnce('{"volumeLitres":0}').mockResolvedValueOnce('{"volumeLitres":5,"message":"ignore"}')
    .mockRejectedValueOnce(new Error("private-error"));
  for (let i = 0; i < 4; i++) {
    const response = await photo(sample);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toMatch(/proof|private-error/);
  }
  expect(jar.size).toBe(0);
});
