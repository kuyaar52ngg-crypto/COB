import { expect, test } from "@playwright/test";
import { loginCustomer } from "../customer";
import { shipment, order as makeOrder } from "./fixture";
import { temporaryDb } from "../dispatcher/fixtures";

test("бронирование и отмена доступны только владельцу", async ({ page, baseURL, context, browser }) => {
  const headers = { origin: baseURL! };
  const post = (url: string, data: object) => page.request.post(url, { data, headers });
  const quote = (await (await post("/api/quote", shipment)).json()).data;
  const input = makeOrder(quote.offer);
  expect((await post("/api/orders", input)).status()).toBe(401);
  await loginCustomer(page);
  expect((await page.request.get("/api/dispatcher/flights")).status()).toBe(403);
  const response = await post("/api/orders", { ...input, ownerId: "forged", role: "dispatcher" });
  expect(response.status()).toBe(201);
  const { number } = (await response.json()).data;
  const db = temporaryDb();
  const owner = await browser.newContext({ baseURL, storageState: await context.storageState() });
  try {
    const { rows: [order] } = await db.$client.query("SELECT id, flight_id FROM orders WHERE number=$1", [number]);
    const path = "/api/account/orders/" + order.id + "/cancel";
    await loginCustomer(page);
    const replay = await post("/api/orders", input);
    expect(replay.status()).toBe(409);
    expect(await replay.text()).not.toContain(number);
    expect((await post(path, {})).status()).toBe(404);
    await page.goto("/account");
    await expect(page.getByText("Заявок пока нет")).toBeVisible();
    await expect(page.locator("body")).not.toContainText(number);
    const { csrfToken } = await (await page.request.get("/api/auth/csrf")).json();
    await page.request.post("/api/auth/callback/credentials", {
      headers: { ...headers, "X-Auth-Return-Redirect": "1" },
      form: { login: process.env.DISPATCHER_LOGIN!, password: process.env.DISPATCHER_PASSWORD!, csrfToken },
    });
    expect((await post("/api/orders", input)).status()).toBe(403);
    const pair = await Promise.all([
      post(path.replace("/account/", "/dispatcher/"), {}),
      owner.request.post(path, { data: {}, headers }),
    ]);
    expect(pair.map(r => r.status())).toEqual([200, 200]);
    const state = await db.$client.query("SELECT remaining_g, remaining_cm3 FROM flights WHERE id=$1", [order.flight_id]);
    expect(state.rows[0]).toEqual({ remaining_g: quote.flight.remainingG, remaining_cm3: quote.flight.remainingCm3 });
  } finally {
    await db.$client.end();
    await owner.close();
  }
});
