import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { aiProviderCredentials, aiSettings } from "./schema";
import { AIUnavailableError, listModels, providerSchema, validModel } from "./provider";
import { credentialInput, sealCredential, unsealCredential, VaultUnavailable } from "./vault";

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
  z.strictObject({ action: z.literal("setKey"), provider: providerSchema, revision, key: credentialInput }),
  z.strictObject({ action: z.literal("deleteKey"), provider: providerSchema, revision, confirmDelete: z.literal(true) }),
]);
export type AICommand = z.infer<typeof command>;
type SettingsChange = Extract<AICommand, { action: "save" | "enable" | "disable" }>;
type CredentialChange = Extract<AICommand, { action: "setKey" | "deleteKey" }>;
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

/** Internal inference snapshot. Joining avoids mixing an old enabled flag with a replaced credential. */
export async function readInferenceSettings() {
  const [row] = await getDb().select({ settings: aiSettings, sealed: aiProviderCredentials.sealed })
    .from(aiSettings).leftJoin(aiProviderCredentials, eq(aiSettings.provider, aiProviderCredentials.provider))
    .where(eq(aiSettings.id, 1));
  const settings = readRecord(row?.settings);
  return { settings, credential: unsealCredential(settings.provider, row?.sealed) };
}

export async function getAISettings() {
  const { settings: { provider, textModel, visionModel, enabled }, credential } = await readInferenceSettings();
  return { provider, textModel, visionModel, enabled, configured: credential !== null };
}

export async function updateAISettings(input: SettingsChange) {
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

export async function changeProviderKey(input: CredentialChange) {
  const sealed = input.action === "setKey" ? sealCredential(input.provider, input.key) : null;
  return getDb().transaction(async tx => {
    const [next] = await tx.update(aiSettings).set({
      enabled: sql`CASE WHEN ${aiSettings.provider} = ${input.provider} THEN false ELSE ${aiSettings.enabled} END`,
      revision: sql`${aiSettings.revision} + 1`,
    }).where(and(eq(aiSettings.id, 1), eq(aiSettings.revision, input.revision))).returning();
    if (!next) throw new StaleSettings();
    const rows = await tx.update(aiProviderCredentials).set({ sealed })
      .where(eq(aiProviderCredentials.provider, input.provider))
      .returning({ provider: aiProviderCredentials.provider });
    if (!rows.length) throw new VaultUnavailable();
    return { settings: readRecord(next), configured: sealed !== null };
  });
}
