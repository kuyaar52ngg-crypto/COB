import "server-only";
import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { getDb, products, type Db, type Transaction } from "@/db";
import type { editProduct, newProduct, productForm } from "@/components/admin/product-schema";
import { normalizeName } from "@/lib/format";
import type { Result } from "@/lib/contracts";

function row(product: typeof products.$inferSelect) {
  const version = createHash("sha256").update(JSON.stringify(product)).digest("hex");
  return { ...product, version };
}

export type CatalogItem = ReturnType<typeof row>;

export async function adminProducts() {
  const all = await getDb().select().from(products).orderBy(products.position, products.name, products.id);
  return all.map(row);
}

function values({ name, unit, inside, insideUnit, price, weight, volume, available }: z.output<typeof productForm>) {
  return { name, unit, inside, insideUnit, priceKop: price, weightG: weight, volumeCm3: volume, available };
}

const conflict = { ok: false, error: {
  code: "CONFLICT", message: "Каталог изменился. Обновите страницу и проверьте данные.",
} } as const;

function lockProductName(tx: Transaction, name: string) {
  return tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${"cob-product-name:" + normalizeName(name)}, 0))`);
}

export async function sameProductName(tx: Db | Transaction, name: string) {
  const target = normalizeName(name);
  // SQL and application normalization agree on whitespace/case and ё.
  const collationIndependent = sql`replace(lower(btrim(regexp_replace(${products.name}, '[[:space:]]+', ' ', 'g'))), 'ё', 'е')`;
  const [same] = await tx.select({ id: products.id }).from(products).where(eq(collationIndependent, target)).limit(1);
  return Boolean(same);
}

type ProductInput = z.output<typeof newProduct>;

export const duplicateProduct = { ok: false, error: {
  code: "CONFLICT", message: "Товар с таким названием уже есть в каталоге.",
  fields: { name: "Выберите другое название." },
} } as const;

export async function insertProduct(tx: Transaction, input: ProductInput, checkDuplicates = false): Promise<Result<CatalogItem>> {
  await lockProductName(tx, input.name);
  if (checkDuplicates && await sameProductName(tx, input.name)) return duplicateProduct;
  const [added] = await tx.insert(products).values({
    ...values(input), id: input.id, position: 1000, image: "/products/parcel.svg",
  }).onConflictDoNothing({ target: products.id }).returning();
  return added ? { ok: true, data: row(added) } : conflict;
}

export function addProduct(input: ProductInput) {
  return getDb().transaction(tx => insertProduct(tx, input));
}

export async function updateProduct(input: z.output<typeof editProduct>): Promise<Result<CatalogItem>> {
  return getDb().transaction<Result<CatalogItem>>(async tx => {
    await lockProductName(tx, input.name);
    const target = eq(products.id, input.id);
    const [current] = await tx.select().from(products).where(target).for("update");
    if (!current) return { ok: false, error: { code: "NOT_FOUND", message: "Товар не найден." } };
    if (row(current).version !== input.version) return conflict;
    const [saved] = await tx.update(products).set(values(input)).where(target).returning();
    return { ok: true, data: row(saved) };
  });
}
