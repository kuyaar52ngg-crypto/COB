import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { and, eq, gte, sql } from "drizzle-orm";
import { flights, getDb, orderItems, orders, statusEvents, type Transaction } from "@/db";
import type { ConfirmInput, Receipt } from "@/lib/contracts";
import { confirmSchema } from "@/lib/order";
import { createProof, tokenHash } from "@/server/tracking/tokens";
import { OrderError } from "./error";
import { orderTariffs } from "@/server/pricing/schema";
import { makeQuote, priceCart, signOffer } from "./quote";

async function reserve(tx: Transaction, input: ConfirmInput, fingerprint: string, ownerId: string): Promise<Receipt> {
  const flightId = input.offer.slice(65);
  const [flight] = await tx.select().from(flights).where(and(
    eq(flights.id, flightId), eq(flights.directionId, input.directionId),
  )).for("update");
  const priced = await priceCart(tx, input, true).catch(error => {
    // После расчёта товар могли снять с продажи или скрыть направление.
    if (error instanceof z.ZodError) {
      const issue = error.issues[0];
      if (issue.path[0] === "directionId" || issue.path.at(-1) === "productId") {
        throw new OrderError(409, {
          code: "OFFER_CHANGED", message: issue.message, fields: { [issue.path.join(".")]: issue.message },
        });
      }
    }
    throw error;
  });
  const { items, totals } = priced;
  async function changed(): Promise<never> {
    const quote = await makeQuote(tx, priced);
    throw new OrderError(409, quote.flight ? {
      code: "OFFER_CHANGED", message: "Условия изменились. Проверьте новый расчёт и подтвердите заявку.", quote,
    } : {
      code: "NO_SPACE", message: "Подходящих рейсов нет. Измените состав или направление.", quote,
    });
  }
  if (!flight || input.offer !== signOffer(priced, { id: flightId, departureAt: flight.departureAt.toISOString() })) {
    return changed();
  }

  const [reserved] = await tx.update(flights).set({
    remainingG: sql`${flights.remainingG} - ${totals.weightG}`,
    remainingCm3: sql`${flights.remainingCm3} - ${totals.volumeCm3}`,
  }).where(and(
    eq(flights.id, flightId), eq(flights.open, true), sql`${flights.departureAt} > clock_timestamp()`,
    gte(flights.remainingG, totals.weightG), gte(flights.remainingCm3, totals.volumeCm3),
  )).returning({ departureAt: flights.departureAt });
  if (!reserved) return changed();

  const { name, contactKind, contact, key, trackingToken } = input;
  const proof = trackingToken && createProof(ownerId, key, trackingToken);
  const number = "СР-" + randomBytes(8).toString("hex").toUpperCase();
  const [order] = await tx.insert(orders).values({
    ownerId, number, flightId, name, contactKind, contact, key, fingerprint, ...totals,
    trackingHash: trackingToken && proof ? tokenHash(trackingToken + proof) : null,
    createdAt: sql`clock_timestamp()`,
  }).returning({ id: orders.id, createdAt: orders.createdAt });
  if (priced.tariff) await tx.insert(orderTariffs).values({ orderId: order.id, ...priced.tariff });
  await tx.insert(orderItems).values(items.map(item => ({ ...item, orderId: order.id })));
  await tx.insert(statusEvents).values({ orderId: order.id, status: "confirmed", at: order.createdAt });
  return {
    number, departureAt: reserved.departureAt.toISOString(), totalKop: totals.totalKop,
    ...(proof && { trackingValid: true, trackingProof: proof }),
  };
}

export async function book(raw: unknown, ownerId: string) {
  const input = confirmSchema.parse(raw);
  const fingerprint = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  return getDb().transaction(async tx => {
    // Второй сеанс сначала ждёт коммита первого. Следующий SELECT получит свежий снимок.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${input.key}, 0))`);
    const [saved] = await tx.select({
      ownerId: orders.ownerId, fingerprint: orders.fingerprint, number: orders.number, totalKop: orders.totalKop,
      departureAt: flights.departureAt, trackingHash: orders.trackingHash,
    }).from(orders).innerJoin(flights, eq(orders.flightId, flights.id)).where(eq(orders.key, input.key));
    if (!saved) return { data: await reserve(tx, input, fingerprint, ownerId), status: 201 };
    if (saved.ownerId !== ownerId || saved.fingerprint !== fingerprint) {
      throw new OrderError(409, {
        code: "KEY_CONFLICT", message: "С этими данными нельзя повторить отправку. Проверьте заявку.",
      });
    }
    const { trackingToken } = input;
    const proof = trackingToken && createProof(ownerId, input.key, trackingToken);
    const valid = trackingToken && proof && saved.trackingHash === tokenHash(trackingToken + proof);
    return {
      data: {
        number: saved.number, departureAt: saved.departureAt.toISOString(), totalKop: saved.totalKop,
        ...(trackingToken && (valid ? { trackingValid: true, trackingProof: proof } : { trackingValid: false })),
      },
      status: 200,
    };
  }, { isolationLevel: "read committed" });
}

export async function confirmOrder(input: ConfirmInput, ownerId: string): Promise<Receipt> {
  return (await book(input, ownerId)).data;
}
