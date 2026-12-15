import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import type { AdminAgentDraftResponse, AdminAgentMutation } from "@/lib/admin-agent";
import type { Result } from "@/lib/contracts";
import { departureAt, weekStart, yakutskDate } from "@/lib/format";
import { directions, flights, getDb, products, type Transaction } from "@/db";
import { newProduct, productForm } from "@/components/admin/product-schema";
import { flightSchema } from "@/components/dispatcher/validation";
import { duplicateProduct, insertProduct, sameProductName } from "@/server/admin/catalog";
import { insertFlight } from "@/server/dispatcher/schedule";
import { checkRateLimit } from "@/server/limits";
import { containsSensitiveInput, flightEvidence, mentionedDirections, productEvidence } from "./provenance";
import { propose } from "./provider";
import { canonicalProduct, type ProposeInput, type SignedDraft } from "./schema";
import { draftTtlMs, issueDraft, readDraft } from "./token";

const inactive = { ok: false, error: {
  code: "CONFLICT", message: "Направление недоступно. Выберите активный пункт.",
  fields: { directionId: "Выберите активный пункт." },
} } as const;
const used = { ok: false, error: {
  code: "CONFLICT", message: "Этот черновик уже использован или запись изменилась. Проверьте каталог или рейсы.",
} } as const;
const invalidDraft = { ok: false, error: {
  code: "CONFLICT", message: "Черновик недействителен или истёк. Если уже подтверждали, проверьте каталог или рейсы перед созданием нового.",
} } as const;
function validation(error: z.ZodError): Result<never> {
  const fields = Object.fromEntries(error.issues.map(issue => [String(issue.path[0] ?? "form"), issue.message]));
  return { ok: false, error: { code: "VALIDATION", message: "Проверьте поля черновика.", fields } };
}

const labels: Record<string, string> = {
  directionId: "точное название активного направления", date: "дату отправления с годом",
  time: "время ЧЧ:ММ по Якутску", name: "название товара", price: "цену упаковки в ₽",
  weight: "массу упаковки в кг", volume: "объём упаковки в м³", unit: "единицу продажи",
  inside: "количество внутри упаковки", insideUnit: "что находится внутри упаковки",
};

function question(error: z.ZodError): Result<AdminAgentDraftResponse> {
  const missing = [...new Set(error.issues.map(issue => String(issue.path[0])))].filter(key => Object.hasOwn(labels, key));
  return { ok: true, data: {
    kind: "question", missing, message: "Уточните в запросе: " + missing.map(key => labels[key]).join(", ") + ".",
  } };
}

async function preview(
  adminId: string, draft: Omit<Extract<SignedDraft, { action: "createFlight" }>, "label">
    | Extract<SignedDraft, { action: "createProduct" }>,
): Promise<Result<AdminAgentDraftResponse>> {
  if (Date.now() >= draft.exp) return invalidDraft;
  const db = getDb();
  const expiresAt = new Date(draft.exp).toISOString();
  if (draft.action === "createFlight") {
    const { directionId, date, time } = draft.fields;
    const [direction] = await db.select({ id: directions.id, name: directions.name, district: directions.district })
      .from(directions).where(and(eq(directions.id, directionId), eq(directions.active, true)));
    if (!direction) return inactive;
    if (date < "2000-01-01") return { ok: false, error: {
      code: "VALIDATION", message: "Укажите будущую дату и время по Якутску.", fields: { date: "Дата уже прошла." },
    } };
    const instant = departureAt(date, time).toISOString();
    const [schedule] = await db.select({
      future: sql<boolean>`clock_timestamp() < ${instant}::timestamptz`,
      exists: sql<boolean>`EXISTS (SELECT 1 FROM ${flights} WHERE ${flights.directionId} = ${directionId} AND ${flights.weekStart} = ${weekStart(date)})`,
    }).from(directions).where(eq(directions.id, directionId));
    if (!schedule?.future) return { ok: false, error: {
      code: "VALIDATION", message: "Укажите будущую дату и время по Якутску.", fields: { date: "Дата или время уже прошли." },
    } };
    if (schedule.exists) return { ok: false, error: {
      code: "CONFLICT", message: "У этого направления уже есть рейс на выбранной неделе.",
      fields: { date: "Выберите другую неделю." },
    } };
    const token = issueDraft(adminId, { ...draft, label: { name: direction.name, district: direction.district } });
    return { ok: true, data: { kind: "draft", draft: { action: "createFlight", direction, date, time, token, expiresAt } } };
  }

  if (await sameProductName(db, draft.fields.name)) return duplicateProduct;
  const token = issueDraft(adminId, draft);
  return { ok: true, data: { kind: "draft", draft: { action: "createProduct", ...draft.fields, token, expiresAt } } };
}

export async function prepareAdminDraft(adminId: string, input: ProposeInput, signal?: AbortSignal): Promise<Result<AdminAgentDraftResponse>> {
  if ("correction" in input) {
    const draft = readDraft(adminId, input.correction.token);
    if (!draft) return invalidDraft;
    if (draft.action === "createFlight") {
      const [existing] = await getDb().select({ id: flights.id }).from(flights).where(eq(flights.id, draft.id));
      if (existing) return used;
      const parsed = flightSchema.safeParse(input.correction.fields);
      if (!parsed.success) return validation(parsed.error);
      return preview(adminId, { id: draft.id, exp: draft.exp, action: draft.action, fields: parsed.data });
    }
    const [existing] = await getDb().select({ id: products.id }).from(products).where(eq(products.id, draft.id));
    if (existing) return used;
    const parsed = productForm.safeParse(input.correction.fields);
    if (!parsed.success) return validation(parsed.error);
    if (containsSensitiveInput(parsed.data.name)) return { ok: false, error: {
      code: "VALIDATION", message: "В названии товара не должно быть ссылок, контактов или ключей.",
      fields: { name: "Уберите чувствительные данные из названия." },
    } };
    return preview(adminId, { ...draft, fields: canonicalProduct(parsed.data) });
  }
  if (containsSensitiveInput(input.prompt)) return { ok: false, error: {
    code: "VALIDATION", message: "Уберите из запроса контакты, ключи, ссылки и пароли. Оставьте только данные рейса или товара.",
  } };
  if (!await checkRateLimit("admin-agent-draft", adminId, 14, 300_000)
    || !await checkRateLimit("admin-agent-total", "all-admins", 42, 300_000)) {
    return { ok: false, error: { code: "RATE_LIMIT", message: "Лимит черновиков. Повторите через несколько минут." } };
  }
  const catalog = await getDb().select({ id: directions.id, name: directions.name, district: directions.district })
    .from(directions).where(eq(directions.active, true)).orderBy(directions.name, directions.id);
  const today = yakutskDate(new Date());
  const matched = mentionedDirections(input.prompt, catalog);
  const options = (matched.length ? matched : catalog)
    .filter(({ name, district }) => !containsSensitiveInput(name + " " + district)).slice(0, 8);
  const result = await propose(input.prompt, options, today, signal);
  if (!result.ok) return result;
  const id = randomUUID();
  const exp = Date.now() + draftTtlMs;
  const predicted = result.data;
  if (predicted.action === "createFlight") {
    const fields = flightSchema.safeParse(flightEvidence(input.prompt, predicted, catalog, today));
    return fields.success ? preview(adminId, { id, exp, action: predicted.action, fields: fields.data }) : question(fields.error);
  }
  if (predicted.action === "createProduct") {
    const fields = productForm.safeParse(productEvidence(input.prompt, predicted));
    return fields.success ? preview(adminId, { id, exp, action: predicted.action, fields: canonicalProduct(fields.data) }) : question(fields.error);
  }
  return { ok: true, data: {
    kind: "question", missing: [],
    message: "Помощник готовит по одному новому рейсу или товару. Опишите один объект; изменения существующих записей делаются в соответствующем разделе.",
  } };
}

async function fulfill(tx: Transaction, draft: SignedDraft): Promise<{ result: Result<AdminAgentMutation>; created?: true }> {
  if (draft.action === "createFlight") {
    const parsed = flightSchema.safeParse(draft.fields);
    if (!parsed.success) return { result: validation(parsed.error) };
    const input = parsed.data;
    const instant = departureAt(input.date, input.time);
    const [existing] = await tx.select({ directionId: flights.directionId, departureAt: flights.departureAt })
      .from(flights).where(eq(flights.id, draft.id)).for("share");
    if (existing) {
      return { result: existing.directionId === input.directionId && existing.departureAt.getTime() === instant.getTime()
        ? { ok: true, data: { action: draft.action, id: draft.id, directionId: input.directionId, departureAt: instant.toISOString() } }
        : used };
    }
    const result = await insertFlight(tx, input, { id: draft.id, label: draft.label });
    if (!result.ok) return { result };
    const { id, directionId, departureAt: savedAt } = result.data;
    return { created: true, result: { ok: true, data: { action: draft.action, id, directionId, departureAt: savedAt } } };
  }

  const parsed = newProduct.safeParse({ ...draft.fields, id: draft.id });
  if (!parsed.success) return { result: validation(parsed.error) };
  const input = parsed.data;
  const [existing] = await tx.select().from(products).where(eq(products.id, draft.id)).for("share");
  if (existing) {
    const same = existing.name === input.name && existing.priceKop === input.price && existing.weightG === input.weight
      && existing.volumeCm3 === input.volume && existing.unit === input.unit && existing.inside === input.inside
      && existing.insideUnit === input.insideUnit && existing.available === input.available;
    return { result: same ? { ok: true, data: { action: draft.action, id: draft.id, name: input.name, available: input.available } } : used };
  }
  const result = await insertProduct(tx, input, true);
  if (!result.ok) return { result };
  const { id, name, available } = result.data;
  return { created: true, result: { ok: true, data: { action: draft.action, id, name, available } } };
}

export async function confirmAdminDraft(adminId: string, token: string): Promise<Result<AdminAgentMutation>> {
  const draft = readDraft(adminId, token);
  if (!draft) return invalidDraft;
  const { result, created } = await getDb().transaction(async tx => {
    // Один и тот же UUID -> один объект. Второй submit ждёт и читает уже созданную запись.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${"cob-admin-draft:" + draft.id}, 0))`);
    if (Date.now() >= draft.exp) return { result: invalidDraft, created: undefined };
    return fulfill(tx, draft);
  });
  if (created && result.ok) console.info("admin-agent: confirmed", { action: result.data.action, id: result.data.id });
  return result;
}
