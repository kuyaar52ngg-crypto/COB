import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { aiSettings } from "./schema";
import { AIUnavailableError, hasKey, listModels, providerSchema, validModel } from "./provider";

const model = z.string().min(1).max(200).nullable();
const revision = z.number().int().nonnegative().max(2147483646);
const selection = { provider: providerSchema, textModel: model, visionModel: model };
const record = z.object({ ...selection, enabled: z.boolean(), revision });
export type AISettingsRecord = z.infer<typeof record>;
export const command = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("models"), provider: providerSchema }),
  z.strictObject({ action: z.literal("save"), ...selection, revision }),
  z.strictObject({ action: z.literal("enable"), revision, acceptCharges: z.literal(true) }),
  z.strictObject({ action: z.literal("disable"), revision }),
]);
export type AICommand = z.infer<typeof command>;
export class StaleSettings extends Error {}

function readRecord(row: unknown) {
  const parsed = record.safeParse(row);
  if (!parsed.success) throw new AIUnavailableError();
  const { provider, textModel, visionModel } = parsed.data;
  if ((textModel && !validModel(provider, textModel)) || (visionModel && !validModel(provider, visionModel))) {
    throw new AIUnavailableError();
  }
  return parsed.data;
}

export async function readAISettings() {
  const rows = await getDb().select().from(aiSettings).where(eq(aiSettings.id, 1));
  return readRecord(rows[0]);
}

export async function getAISettings() {
  const { provider, textModel, visionModel, enabled } = await readAISettings();
  return { provider, textModel, visionModel, enabled, configured: hasKey(provider) };
}

export async function updateAISettings(input: Exclude<AICommand, { action: "models" }>) {
  const current = await readAISettings();
  if (current.revision !== input.revision) throw new StaleSettings();
  const { provider, textModel, visionModel } = input.action === "save" ? input : current;
  if (input.action !== "disable") {
    if (!textModel && !visionModel) throw new AIUnavailableError("INVALID_INPUT");
    const { models } = await listModels(provider);
    if ((textModel && !models.some(m => m.id === textModel))
      || (visionModel && !models.some(m => m.id === visionModel && m.vision))) {
      throw new AIUnavailableError("INVALID_INPUT");
    }
  }

  // A new provider/model selection is always inactive until separately approved.
  const rows = await getDb().update(aiSettings).set({
    provider, textModel, visionModel, enabled: input.action === "enable", revision: sql`${aiSettings.revision} + 1`,
  }).where(and(eq(aiSettings.id, 1), eq(aiSettings.revision, input.revision))).returning();
  if (!rows.length) throw new StaleSettings();
  return readRecord(rows[0]);
}
