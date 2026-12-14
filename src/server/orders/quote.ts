import "server-only";
import { createHmac } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { withFuel } from "@/lib/pricing";
import { readTariff } from "@/server/pricing/settings";
import { z } from "zod";
import { directions, getDb, type Transaction } from "@/db";
import type { Cart, Flight, Quote } from "@/lib/contracts";
import { calculate, cartSchema, pickFlight } from "@/lib/order";
import { verifiedCargo } from "@/server/cargo/proof";
import { readOptions, readProducts, schedule } from "./catalog";

export async function priceCart(tx: Transaction, cart: Cart, lock = false) {
  cart = await verifiedCargo(cart);
  const select = tx.select({
    id: directions.id, name: directions.name, district: directions.district,
  }).from(directions).where(and(eq(directions.id, cart.directionId), eq(directions.active, true)));
  const [direction] = await (lock ? select.for("share") : select);
  if (!direction) {
    throw new z.ZodError([{
      code: "custom", path: ["directionId"], message: "Направление недоступно. Выберите другое.",
    }]);
  }
  const ids = cart.items.flatMap(item => item.kind === "product" ? [item.productId] : []);
  const products = ids.length ? await readProducts(tx, ids, lock) : [];
  const price = calculate(cart, products);
  const tariff = await readTariff(tx, direction.id, lock);
  return {
    direction, ...price,
    ...(tariff?.enabled ? { ...withFuel(price.totals, tariff), tariffRevision: tariff.revision } : {}),
  };
}

type Priced = Awaited<ReturnType<typeof priceCart>>;

export function signOffer(priced: Priced, { id, departureAt }: Pick<Flight, "id" | "departureAt">) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("Для подтверждения нужен AUTH_SECRET.");
  const signature = createHmac("sha256", secret)
    .update(JSON.stringify(["offer", priced, id, departureAt])).digest("hex");
  return signature + "." + id;
}

export async function makeQuote(tx: Transaction, priced: Priced): Promise<Quote> {
  const next = pickFlight(priced.totals, await schedule(tx, priced.direction.id));
  return {
    totals: priced.totals, ...(priced.tariff && { tariff: priced.tariff }),
    ...next, offer: next.flight ? signOffer(priced, next.flight) : null,
  };
}

export function quoteCart(input: unknown): Promise<Quote> {
  const cart = cartSchema.parse(input);
  return getDb().transaction(async tx => makeQuote(tx, await priceCart(tx, cart)), readOptions);
}
