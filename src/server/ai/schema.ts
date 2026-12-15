import { sql } from "drizzle-orm";
import { boolean, check, integer, pgTable, smallint, text } from "drizzle-orm/pg-core";

export const aiSettings = pgTable("ai_settings", {
  id: smallint("id").primaryKey().default(1),
  provider: text("provider", { enum: ["openrouter", "openai"] }).notNull().default("openrouter"),
  textModel: text("text_model"),
  visionModel: text("vision_model"),
  enabled: boolean("enabled").notNull().default(false),
  revision: integer("revision").notNull().default(0),
}, t => [
  check("ai_settings_id_check", sql`${t.id} = 1`),
  check("ai_settings_provider_check", sql`${t.provider} IN ('openrouter', 'openai')`),
  check("ai_settings_text_model_check", sql`${t.textModel} ~ '^[a-zA-Z0-9][a-zA-Z0-9._/:-]{0,199}$'`),
  check("ai_settings_vision_model_check", sql`${t.visionModel} ~ '^[a-zA-Z0-9][a-zA-Z0-9._/:-]{0,199}$'`),
  check("ai_settings_enabled_check", sql`NOT ${t.enabled} OR ${t.textModel} IS NOT NULL OR ${t.visionModel} IS NOT NULL`),
  check("ai_settings_revision_check", sql`${t.revision} >= 0`),
]).enableRLS();

// Only the encrypted value can change. The two provider slots are provisioned by migration.
export const aiProviderCredentials = pgTable("ai_provider_credentials", {
  provider: text("provider", { enum: ["openrouter", "openai"] }).primaryKey(),
  sealed: text("sealed"),
}, t => [
  check("ai_provider_credentials_provider", sql`${t.provider} IN ('openrouter', 'openai')`),
  check("ai_provider_credentials_envelope", sql`octet_length(${t.sealed}) <= 726 AND ${t.sealed} ~ '^v1[.][A-Za-z0-9_-]{16}[.][A-Za-z0-9_-]{22}[.][A-Za-z0-9_-]{22,}$'`),
]).enableRLS();
