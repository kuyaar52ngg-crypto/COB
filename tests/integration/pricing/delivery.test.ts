import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/admin/delivery/route";
import { getDb, orders, users } from "@/db";
import { initialDirections } from "@/db/directions";
import type { Cart } from "@/lib/contracts";
import { myOrders } from "@/server/account";
import { quoteCart } from "@/server/orders";
import { book } from "@/server/orders/confirm";
import { deliveryRoutes } from "@/server/pricing/settings";
import { customer, request } from "../order/fixture";

let role: string | null;
vi.mock("@/auth", () => ({ auth: async () => role ? { user: { id: "test", role } } : null }));
const directionId = initialDirections.find(row => row.name === "Амга")!.id;
const setup = { directionId, enabled: true, revision: 0, distanceKm: "1000", consumption: "20", fuelPrice: "80" };
const cart: Cart = { directionId, items: [{ kind: "product", productId: "oil", quantity: 1 }] };
const change = (values = {}, headers = {}) => POST(request("admin/delivery", { ...setup, ...values }, headers));

it("настройки недоступны гостю, заказчику и оператору; отклоняем чужой Origin и подмену цены", async () => {
  role = null;
  expect((await change()).status).toBe(401);
  for (role of ["customer", "dispatcher"]) expect((await change()).status).toBe(403);
  role = "admin";
  expect((await change({}, { origin: "https://example.invalid" })).status).toBe(403);
  expect((await change({ shippingKop: 1 })).status).toBe(422);
  expect((await change({ fuelPrice: "0" })).status).toBe(422);
  expect((await change({ directionId: "missing" })).status).toBe(404);
  expect((await deliveryRoutes()).find(row => row.id === directionId)?.tariff).toBeNull();
});

it("не теряет одновременные правки; нужна новая оферта, сохранённый заказ остаётся по старой цене", async () => {
  role = "admin";
  const db = getDb();
  const owner = randomUUID();
  await db.insert(users).values({ id: owner, name: "Тест", login: "tariff@example.invalid", role: "customer", passwordHash: randomUUID() });
  const original = await quoteCart(cart);
  expect(original.totals.shippingKop).toBe(120000);
  expect(original.tariff).toBeUndefined();
  const justOnce = await Promise.all([change(), change()]);
  expect(justOnce.map(r => r.status).sort()).toEqual([200, 409]);
  const updated = await quoteCart({ ...cart, tariff: { fuelKop: 1 }, shippingKop: 1 });
  expect(updated.tariff).toMatchObject({ distanceKm: 1000, consumptionCentiL: 2000, fuelPriceKop: 8000, fuelKop: 4800 });
  expect(updated.totals).toMatchObject({
    shippingKop: 124800, byWeightKop: 124800, byVolumeKop: 104000, goodsKop: 180000, totalKop: 304800,
  });
  expect((await quoteCart({ ...cart, directionId: initialDirections[0].id })).totals.shippingKop).toBe(120000);
  const stale = customer(original.offer!, cart);
  await expect(book(stale, owner)).rejects.toMatchObject({
    status: 409, issue: { code: "OFFER_CHANGED", quote: { offer: updated.offer, tariff: updated.tariff } },
  });
  expect(await db.$count(orders, eq(orders.key, stale.key))).toBe(0);
  const accepted = customer(updated.offer!, cart);
  const booked = await book(accepted, owner);
  expect(booked.status).toBe(201);
  // Меняем параметры без изменения суммы. Подпись защищает и параметры тарифа.
  expect((await change({ revision: 1, distanceKm: "1250", consumption: "16" })).status).toBe(200);
  const repriced = await quoteCart(cart);
  expect(repriced.totals).toEqual(updated.totals);
  await expect(book(customer(updated.offer!, cart), owner)).rejects.toMatchObject({ status: 409 });
  expect((await change({ revision: 2, distanceKm: "2000" })).status).toBe(200);
  expect((await quoteCart(cart)).totals.shippingKop).toBe(129600);
  expect((await change({ revision: 3, enabled: false })).status).toBe(200);
  const disabled = await quoteCart(cart);
  expect(disabled.totals).toEqual(original.totals);
  expect(disabled.tariff).toBeUndefined();
  expect((await book(accepted, owner)).data).toEqual(booked.data);
  expect((await myOrders(owner))[0]).toMatchObject({ tariff: updated.tariff, totalKop: 304800, shippingKop: 124800 });
});
