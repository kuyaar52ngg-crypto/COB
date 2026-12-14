import "server-only";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import { directions, getDb, type Transaction } from "@/db";
import type { Result } from "@/lib/contracts";
import type { DeliveryRoute, DeliveryTariff, tariffSchema } from "@/lib/pricing";
import { deliveryTariffs } from "./schema";

const fields = {
  distanceKm: deliveryTariffs.distanceKm, fuelPriceKop: deliveryTariffs.fuelPriceKop,
  consumptionCentiL: deliveryTariffs.consumptionCentiL, revision: deliveryTariffs.revision,
  enabled: deliveryTariffs.enabled,
};

export async function deliveryRoutes(): Promise<DeliveryRoute[]> {
  const rows = await getDb().select({
    id: directions.id, name: directions.name, district: directions.district, active: directions.active,
    tariff: fields,
  }).from(directions).leftJoin(deliveryTariffs, eq(directions.id, deliveryTariffs.directionId));
  return rows.sort((a, b) => a.name.localeCompare(b.name, "ru"));
}

export async function readTariff(tx: Transaction, directionId: string, lock: boolean) {
  const query = tx.select(fields).from(deliveryTariffs).where(eq(deliveryTariffs.directionId, directionId));
  const [row] = await (lock ? query.for("share") : query);
  return row;
}

export function saveTariff(input: z.output<typeof tariffSchema>): Promise<Result<DeliveryTariff>> {
  const { directionId, revision, ...settings } = input;
  return getDb().transaction<Result<DeliveryTariff>>(async tx => {
    // Блокируем само направление, даже если тариф создаётся впервые.
    // Подтверждение держит на той же строке FOR SHARE до конца резерва.
    const [row] = await tx.select({ id: directions.id }).from(directions)
      .where(eq(directions.id, directionId)).for("update");
    if (!row) return { ok: false, error: { code: "NOT_FOUND", message: "Направление не найдено." } };
    const current = await readTariff(tx, directionId, false);
    if ((current?.revision ?? 0) !== revision) {
      return { ok: false, error: {
        code: "CONFLICT", message: "Тариф изменён в другом окне. Обновите страницу и проверьте новые значения.",
      } };
    }
    const data = { ...settings, revision: revision + 1 };
    await tx.insert(deliveryTariffs).values({ directionId, ...data })
      .onConflictDoUpdate({ target: deliveryTariffs.directionId, set: data });
    return { ok: true, data };
  });
}
