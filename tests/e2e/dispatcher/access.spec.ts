import { randomBytes } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { temporaryDb, resetDispatcherAttempts } from "./fixtures";

async function credentials(request: APIRequestContext, origin: string, login: string, password: string) {
  const { csrfToken } = await (await request.get("/api/auth/csrf")).json();
  const reply = await request.post("/api/auth/callback/credentials", {
    headers: { origin, "X-Auth-Return-Redirect": "1" }, form: { login, password, csrfToken },
  });
  return new URL((await reply.json()).url).searchParams;
}

test("Credentials, прямые запросы, роль, выход, истечение и лимит", async ({ request, page, baseURL, playwright }) => {
  const origin = baseURL!;
  const path = "/api/dispatcher";
  const db = temporaryDb();
  const { rows: [order] } = await db.$client.query("SELECT id, flight_id, contact FROM orders WHERE contact = 'demo1@example.invalid' LIMIT 1");
  const details = path + "/flights/" + order.flight_id + "/orders";
  const login = process.env.DISPATCHER_LOGIN!;
  const password = process.env.DISPATCHER_PASSWORD!;
  try {
    for (const [url, method] of [
      ["/flights", "GET"], ["/directions", "GET"], ["/flights", "POST"],
      ["/directions", "POST"], ["/directions/random", "PATCH"],
      ["/flights/" + order.flight_id + "/orders", "GET"], ["/orders/" + order.id + "/cancel", "POST"],
    ]) {
      const reply = await request.fetch(path + url, { method, headers: { origin } });
      expect(reply.status(), url).toBe(401);
      expect(await reply.text()).not.toContain(order.contact);
      expect(reply.headers()["cache-control"]).toContain("no-store");
    }
    await page.goto("/dispatcher");
    await expect(page).toHaveURL(/\/login/);
    const bad = randomBytes(16).toString("hex");
    expect((await credentials(request, origin, login, bad)).get("code")).toBe("credentials");
    expect((await credentials(request, origin, bad, bad)).get("code")).toBe("credentials");
    expect((await credentials(request, origin, login, password)).has("error")).toBeFalsy();
    const reply = await request.get(details);
    expect(reply.status()).toBe(200);
    const body = await reply.text();
    expect(body).toContain(order.contact);
    expect(body).toContain("Учебники");
    expect(body).not.toMatch(/fingerprint|trackingHash|"key"/);
    expect(reply.headers()["cache-control"]).toContain("no-store");
    const cancel = path + "/orders/" + order.id + "/cancel";
    expect((await request.post(cancel, { data: {}, headers: { origin: "https://example.invalid" } })).status()).toBe(403);
    await db.$client.query("UPDATE users SET active = false WHERE login = $1", [login]);
    expect([401, 403]).toContain((await request.get(details)).status());
    expect([401, 403]).toContain((await request.post(cancel, { data: {}, headers: { origin } })).status());
    await db.$client.query("UPDATE users SET active = true WHERE login = $1", [login]);
    const replay = await playwright.request.newContext({ baseURL, storageState: await request.storageState() });
    const { csrfToken } = await (await request.get("/api/auth/csrf")).json();
    await request.post("/api/auth/signout", {
      form: { csrfToken }, headers: { origin, "X-Auth-Return-Redirect": "1" },
    });
    expect((await replay.get(details)).status()).toBe(401);
    await replay.dispose();
    expect((await credentials(request, origin, login, password)).has("error")).toBeFalsy();
    expect((await request.get(details)).status()).toBe(200);
    await db.$client.query("UPDATE rate_limits SET expires_at = now() WHERE key_hash LIKE 'session:%'");
    expect((await request.get(details)).status()).toBe(401);
    for (let i = 0; i < 8; i++) {
      await credentials(request, origin, bad, bad);
    }
    expect((await credentials(request, origin, bad, bad)).get("code")).toBe("rate_limit");
  } finally {
    await db.$client.query("UPDATE users SET active = true WHERE login = $1", [login]);
    await db.$client.end();
    await resetDispatcherAttempts();
  }
});
