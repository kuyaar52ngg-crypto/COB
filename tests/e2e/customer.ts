import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";

export async function loginCustomer(page: Page): Promise<void> {
  const request = page.request;
  const csrf = await request.get("/api/auth/csrf");
  const origin = new URL(csrf.url()).origin;
  const { csrfToken } = await csrf.json();
  const email = randomUUID() + "@example.invalid";
  const password = randomUUID();
  const registration = await request.post("/api/register", {
    headers: { origin }, data: { name: "Заказчик", email, password },
  });
  expect(registration.ok()).toBeTruthy();
  await request.post("/api/auth/callback/credentials", {
    headers: { origin, "X-Auth-Return-Redirect": "1" }, form: { login: email, password, csrfToken },
  });
  expect((await (await request.get("/api/auth/session")).json()).user?.role).toBe("customer");
}
