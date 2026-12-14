import { randomUUID } from "node:crypto";
import { CHOKURDAKH_ID } from "@/db/directions";
import type { Cart, ConfirmInput } from "@/lib/contracts";

export const cart: Cart = {
  directionId: CHOKURDAKH_ID,
  items: [
    { kind: "product", productId: "oil", quantity: 2 },
    { kind: "product", productId: "eggs", quantity: 4 },
    { kind: "custom", name: "Коробка", weightKg: "13", volumeM3: "0,10", quantity: 1 },
  ],
};

export function customer(offer: string, source = cart): ConfirmInput {
  return {
    ...source, offer, key: randomUUID(), name: "Заказчик", contactKind: "email", contact: "test@example.invalid",
  };
}

const origin = "http://localhost:3000";
export function request(path: string, input: unknown, headers: Record<string, string> = {}) {
  return new Request(origin + "/api/" + path, {
    method: "POST", body: JSON.stringify(input),
    headers: { origin, "content-type": "application/json", ...headers },
  });
}
