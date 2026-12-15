import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { GET as list } from "@/app/api/account/orders/route";
import { GET as getOwnStatus } from "@/app/api/account/orders/[id]/tracking/route";
import { POST as share } from "@/app/api/account/orders/[id]/link/route";
import { POST as getStatus } from "@/app/api/track/route";
import { getDb, orders, users } from "@/db";
import { hashPassword } from "@/lib/password";
import { confirmOrder, quoteCart } from "@/server/orders";
import { replaceLink } from "@/server/tracking";
import { linkVersion } from "@/server/tracking/tokens";
import { cart, customer, request } from "../order/fixture";

const sessions = vi.hoisted(() => ({ user: null as { id: string; role: "customer" | "dispatcher" } | null }));
vi.mock("@/auth", () => ({ auth: async () => sessions.user ? { user: sessions.user } : null }));
const ownerId = randomUUID();
const otherId = randomUUID();

beforeAll(async () => {
  const passwordHash = await hashPassword(randomUUID());
  await getDb().insert(users).values([
    { id: ownerId, login: "first@example.invalid", role: "customer", name: "Первый", passwordHash },
    { id: otherId, login: "second@example.invalid", role: "customer", name: "Второй", passwordHash },
  ]);
});

test("Владелец и получатель ссылки видят только разрешённые сведения; замена отзывает доступ", async () => {
  const input = { ...customer((await quoteCart(cart)).offer!), trackingToken: randomBytes(32).toString("hex") };
  const receipt = await confirmOrder(input, ownerId);
  const [order] = await getDb().select({ id: orders.id, hash: orders.trackingHash }).from(orders).where(eq(orders.key, input.key));
  const own = "account/orders/" + order.id;
  const context = { params: Promise.resolve({ id: order.id }) };
  const load = (path: string) => new Request("http://localhost:3000/api/" + path);
  const ownList = () => list(load("account/orders"));
  const ownStatus = () => getOwnStatus(load(own + "/tracking"), context);
  const issue = () => share(request(own + "/link", {}), context);
  const follow = (token: string) => getStatus(request("track", { token }));
  const oldLink = input.trackingToken + receipt.trackingProof;

  expect((await ownList()).status).toBe(401);
  expect((await ownStatus()).status).toBe(401);
  expect((await issue()).status).toBe(401);
  sessions.user = { id: otherId, role: "customer" };
  expect((await (await ownList()).json()).data).toEqual([]);
  expect((await ownStatus()).status).toBe(404);
  expect((await issue()).status).toBe(404);

  sessions.user = { id: ownerId, role: "customer" };
  const ownResponse = await ownList();
  expect(ownResponse.headers.get("Cache-Control")).toBe("private, no-store");
  const { data: shipments } = await ownResponse.json();
  expect(shipments).toHaveLength(1);
  expect(Object.keys(shipments[0]).sort()).toEqual(["departureAt", "destination", "id", "number", "status"]);
  expect(shipments[0].number).toBe(receipt.number);
  const details = await ownStatus();
  expect(details.status).toBe(200);
  const { data: summary } = await details.json();
  expect((await share(request(own + "/link", {}, { origin: "http://localhost:3001" }), context)).status).toBe(403);

  const shared = await issue();
  expect(shared.status).toBe(200);
  expect(shared.headers.get("Cache-Control")).toBe("private, no-store");
  const { data: { token } } = await shared.json();
  expect(token === (await (await issue()).json()).data.token).toBe(true);

  sessions.user = null;
  expect((await follow(oldLink)).status).toBe(200);
  const sharedStatus = await follow(token);
  expect(sharedStatus.status).toBe(200);
  expect(sharedStatus.headers.get("Cache-Control")).toBe("private, no-store");
  const { data: publicStatus } = await sharedStatus.json();
  expect(Object.keys(publicStatus).sort()).toEqual(["departureAt", "destination", "events", "number", "status"]);
  expect(publicStatus).toEqual(summary);

  const rotated = await replaceLink(order.id, input.contact, linkVersion(order.id, order.hash));
  expect(rotated.ok).toBe(true);
  expect((await follow(oldLink)).status).toBe(404);
  expect((await follow(token)).status).toBe(404);

  sessions.user = { id: ownerId, role: "customer" };
  const after = await issue();
  expect(after.status).toBe(200);
  const { data: latest } = await after.json();
  expect(latest.token !== token).toBe(true);
  expect((await follow(latest.token)).status).toBe(200);
});
