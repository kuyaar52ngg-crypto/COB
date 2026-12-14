import { and, eq, sql } from "drizzle-orm";
import { flights, getDb, orders, statusEvents } from "@/db";
import type { Result } from "@/lib/contracts";

type Cancellation = Result<{ status: "cancelled" }>;

export async function cancelOrder(orderId: string, ownerId?: string): Promise<Cancellation> {
  return getDb().transaction<Cancellation>(async tx => {
    const [order] = await tx.select({
      status: orders.status, flightId: orders.flightId, weight: orders.weightG, volume: orders.volumeCm3,
    }).from(orders).where(and(eq(orders.id, orderId),
      ownerId === undefined ? undefined : eq(orders.ownerId, ownerId))).for("update");
    if (!order) return { ok: false, error: { code: "NOT_FOUND", message: "Заявка не найдена." } };
    const success: Cancellation = { ok: true, data: { status: "cancelled" } };
    if (order.status === "cancelled") return success;
    if (order.status !== "confirmed") {
      return { ok: false, error: { code: "CONFLICT", message: "Можно отменить только подтверждённую заявку." } };
    }
    // Сначала дожидаемся блокировки. Проверка часов в WHERE первого запроса
    // могла бы пройти ещё до ожидания конкурирующей транзакции.
    await tx.select({ id: flights.id }).from(flights).where(eq(flights.id, order.flightId)).for("update");
    const [updated] = await tx.update(flights).set({
      remainingG: sql`${flights.remainingG} + ${order.weight}`,
      remainingCm3: sql`${flights.remainingCm3} + ${order.volume}`,
    }).where(and(eq(flights.id, order.flightId), sql`${flights.departureAt} > clock_timestamp()`))
      .returning({ id: flights.id });
    if (!updated) {
      return { ok: false, error: { code: "CONFLICT", message: "Время отправления уже наступило." } };
    }
    await tx.update(orders).set({ status: "cancelled" }).where(eq(orders.id, orderId));
    await tx.insert(statusEvents).values({ orderId, status: "cancelled", at: sql`clock_timestamp()` });
    return success;
  }).catch((): Cancellation => ({
    ok: false, error: { code: "UNAVAILABLE", message: "Не удалось отменить заявку. Обновите список." },
  }));
}
