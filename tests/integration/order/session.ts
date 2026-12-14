import { randomUUID } from "node:crypto";
import { beforeAll, vi } from "vitest";
import { getDb, users } from "@/db";
import { hashPassword } from "@/lib/password";

export const ownerId = randomUUID();

vi.mock("@/auth", () => ({ auth: async () => ({ user: { id: ownerId, role: "customer" } }) }));

beforeAll(async () => {
  await getDb().insert(users).values({
    id: ownerId, login: "customer@example.invalid", name: "Заказчик", role: "customer",
    passwordHash: await hashPassword(randomUUID()),
  });
});
