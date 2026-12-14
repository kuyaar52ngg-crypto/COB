import "server-only";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import { getDb, products } from "@/db";
import type { editProduct, newProduct, productForm } from "@/components/admin/product-schema";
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

export async function addProduct(input: z.output<typeof newProduct>): Promise<Result<CatalogItem>> {
  const [added] = await getDb().insert(products).values({
    ...values(input), id: input.id, position: 1000, image: "/products/parcel.svg",
  }).onConflictDoNothing({ target: products.id }).returning();
  return added ? { ok: true, data: row(added) } : conflict;
}

export async function updateProduct(input: z.output<typeof editProduct>): Promise<Result<CatalogItem>> {
  return getDb().transaction<Result<CatalogItem>>(async tx => {
    const target = eq(products.id, input.id);
    const [current] = await tx.select().from(products).where(target).for("update");
    if (!current) return { ok: false, error: { code: "NOT_FOUND", message: "Товар не найден." } };
    if (row(current).version !== input.version) return conflict;
    const [saved] = await tx.update(products).set(values(input)).where(target).returning();
    return { ok: true, data: row(saved) };
  });
}
