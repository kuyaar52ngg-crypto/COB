import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { eq } from "drizzle-orm";
import { expect, test, vi } from "vitest";
import { getDb, users } from "@/db";
import { GET, POST, PATCH } from "@/app/api/admin/products/route";
import { GET as directions } from "@/app/api/dispatcher/directions/route";
import { PATCH as account } from "@/app/api/account/route";
import { POST as register } from "@/app/api/register/route";
import { getCatalog, quoteCart } from "@/server/orders";
import { isAdmin, isStaff } from "@/server/access";
import { verifyPassword } from "@/lib/password";
import type { UserRole } from "@/lib/roles";
import { cart, request } from "../order/fixture";

const session = vi.hoisted(() => ({ role: null as UserRole | null }));
vi.mock("@/auth", () => ({ auth: async () => session.role ? { user: { id: "test", role: session.role } } : null }));

const url = "http://localhost:3000/api/admin/products";
const draft = {
  name: "Тестовая крупа", price: "15,10", weight: "1.001", volume: "0,001025", unit: "коробка",
  inside: "4", insideUnit: "пачка", available: false, id: randomUUID(),
};

test("администратор управляет каталогом и рейсами, но не действует от лица заказчика", async () => {
  expect((await register(request("register", {
    email: "account@example.invalid", name: "Тест", password: randomUUID(), role: "admin",
  }))).status).toBe(422);
  for (const role of [null, "customer", "dispatcher", "admin"] as const) {
    session.role = role;
    const staff = role === "dispatcher" || role === "admin";
    const denied = role ? 403 : 401;
    expect(await isAdmin()).toBe(role === "admin");
    expect(await isStaff()).toBe(staff);
    expect((await directions(new Request("http://localhost:3000/api/dispatcher/directions"))).status).toBe(staff ? 200 : denied);
    const list = await GET(new Request(url));
    expect(list.headers.get("cache-control")).toContain("no-store");
    if (role !== "admin") {
      expect(list.status).toBe(denied);
      expect((await POST(request("admin/products", draft))).status).toBe(denied);
      expect((await PATCH(request("admin/products", draft))).status).toBe(denied);
    } else {
      expect(list.status).toBe(200);
      expect((await account(request("account", {}))).status).toBe(403);
      expect((await POST(request("admin/products", draft, { origin: "https://elsewhere.invalid" }))).status).toBe(403);
      expect((await PATCH(request("admin/products", draft, { origin: "" }))).status).toBe(403);
    }
  }
});

test("редактирование видимости, округление и одновременное сохранение каталога", async () => {
  session.role = "admin";
  for (const values of [{ name: " " }, { price: "1.001" }, { weight: "-0.5" }, { volume: "17" }, { image: "external" }]) {
    expect((await POST(request("admin/products", { ...draft, ...values }))).status).toBe(422);
  }
  const created = await POST(request("admin/products", draft));
  expect(created.status).toBe(200);
  const { data } = await created.json();
  expect(data).toMatchObject({ id: draft.id, available: false, priceKop: 1510, weightG: 1001, volumeCm3: 1025 });
  expect((await POST(request("admin/products", draft))).status).toBe(409);
  const visible = async () => (await getCatalog()).products.find(p => p.id === draft.id);
  expect(await visible()).toBeUndefined();
  const update = (price: string) => PATCH(request("admin/products", { ...draft, available: true, price, version: data.version }));
  const results = await Promise.all([update("24,99"), update("19")]);
  expect(results.map(r => r.status).sort()).toEqual([200, 409]);
  const product = await visible();
  expect([2499, 1900]).toContain(product?.priceKop);
  const quote = await quoteCart({ directionId: cart.directionId, items: [{ kind: "product", productId: draft.id, quantity: 1 }] });
  expect(quote.totals.goodsKop).toBe(product?.priceKop);
});

test("CLI хеширует пароль и не меняет существующие учётные записи", async () => {
  const db = getDb();
  const password = randomUUID();
  const create = (login: string, secret: string) => spawnSync(process.execPath, ["--import", "tsx", "scripts/create-admin.ts"], {
    env: { NODE_ENV: "test", PATH: process.env.PATH, DATABASE_URL: process.env.DATABASE_URL, COB_ADMIN_LOGIN: login, COB_ADMIN_PASSWORD: secret },
    encoding: "utf8", timeout: 15_000,
  });
  expect(create("AdminOne", "short").status).toBe(1);
  const result = create("AdminOne", password);
  expect(result.status).toBe(0);
  expect((result.stdout + result.stderr).includes(password)).toBe(false);
  expect(create("adminone", randomUUID()).status).toBe(1);
  expect(create("dispatcher", randomUUID()).status).toBe(1);
  const [admin] = await db.select().from(users).where(eq(users.login, "adminone"));
  expect(admin.role).toBe("admin");
  expect(await verifyPassword(password, admin.passwordHash)).toBe(true);
  const [operator] = await db.select().from(users).where(eq(users.login, "dispatcher"));
  expect(operator.role).toBe("dispatcher");
});
