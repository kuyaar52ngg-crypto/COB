import { z } from "zod";
import { cartSchema } from "@/lib/order";
import type { Cart } from "@/lib/contracts";

const draft = cartSchema.extend({
  items: cartSchema.shape.items.or(z.tuple([])),
  directionId: cartSchema.shape.directionId.or(z.literal("")),
});
const storageKey = "northern.cart.v1";

export function readDraft(initial: Cart) {
  try {
    const value = localStorage.getItem(storageKey);
    if (!value) return { cart: initial };
    const parsed = draft.safeParse(JSON.parse(value));
    if (parsed.success) return { cart: parsed.data };
    return { cart: initial, warning: "Не удалось восстановить заявку. Заполните её заново." };
  } catch (error) {
    return { cart: initial, warning: error instanceof SyntaxError
      ? "Не удалось восстановить заявку. Заполните её заново."
      : "Хранилище недоступно. Заявка сохранится только до обновления страницы." };
  }
}

export function writeDraft(cart: Cart) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(cart));
  } catch {
    return "Не удалось сохранить заявку. Не обновляйте страницу до оформления.";
  }
}

// До ответа повторяем именно показанное предложение. Контакт и имя сюда не попадают.
const amount = z.int().nonnegative();
const pendingSchema = z.object({
  key: z.uuidv4(),
  trackingToken: z.string().max(128).optional(),
  cart: cartSchema,
  offer: z.string().min(1).max(256),
  departureAt: z.iso.datetime(),
  totalKop: amount,
});
export type Pending = z.infer<typeof pendingSchema>;
const pendingKey = "northern.pending.v1";

export function readPending() {
  try {
    return pendingSchema.safeParse(JSON.parse(sessionStorage.getItem(pendingKey) ?? "null")).data;
  } catch {
    return undefined;
  }
}

export function writePending(value?: Pending) {
  try {
    if (value) sessionStorage.setItem(pendingKey, JSON.stringify(value));
    else sessionStorage.removeItem(pendingKey);
  } catch {
    return "Хранилище недоступно. Не обновляйте страницу, пока не получите номер.";
  }
}
