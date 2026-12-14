import "server-only";
import { z } from "zod";
import { boundedText } from "@/server/assistant/body";

export const providerSchema = z.enum(["openrouter", "openai"]);
export type Provider = z.infer<typeof providerSchema>;
export type ListedModel = { id: string; vision: boolean };
export type ModelCatalog = { models: ListedModel[]; general: boolean };

export class AIUnavailableError extends Error {
  constructor(readonly code: "DISABLED" | "UNCONFIGURED" | "INVALID_INPUT" | "UNAVAILABLE" = "UNAVAILABLE") {
    super("AI недоступен.");
  }
}

// Endpoints and credentials never come from the database, browser or model.
const endpoints = {
  openrouter: {
    models: "https://openrouter.ai/api/v1/models/user",
    chat: "https://openrouter.ai/api/v1/chat/completions",
  },
  openai: {
    models: "https://api.openai.com/v1/models",
    chat: "https://api.openai.com/v1/responses",
  },
};

function credential(provider: Provider) {
  return (provider === "openrouter" ? process.env.OPENROUTER_API_KEY : process.env.OPENAI_API_KEY)?.trim();
}

export function hasKey(provider: Provider) {
  return Boolean(credential(provider));
}

class MissingCatalog extends Error {}

async function request(url: string, provider: Provider, signal: AbortSignal, maxBytes: number, body?: object) {
  const token = credential(provider);
  if (!token) throw new AIUnavailableError("UNCONFIGURED");
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined,
    cache: "no-store", redirect: "error", signal,
  });
  if (!response.ok || Number(response.headers.get("content-length")) > maxBytes) {
    void response.body?.cancel().catch(() => {});
    if (response.status === 404 && url === endpoints.openrouter.models) throw new MissingCatalog();
    throw new AIUnavailableError();
  }
  const raw = await boundedText(response.body, maxBytes);
  if (raw.includes(token)) throw new AIUnavailableError();
  return JSON.parse(raw) as unknown;
}

export function complete(provider: Provider, body: object, signal: AbortSignal) {
  return request(endpoints[provider].chat, provider, signal, 96 * 1024, body);
}

const listing = z.object({ data: z.array(z.unknown()).max(5000) });
const modelSchema = z.object({
  id: z.string().min(1).max(200),
  architecture: z.object({ input_modalities: z.array(z.string()), output_modalities: z.array(z.string()) }).optional(),
});

// /v1/models lists all OpenAI products, including audio, embeddings and image generation.
// Only known Responses families with text + image input belong in these selectors.
const responses = /^gpt-(?:4(?:o(?:-mini)?|\.1(?:-(?:mini|nano))?)|5(?:\.\d+)?(?:-(?:mini|nano))?|6(?:\.\d+)?-(?:astra|sol|terra|luna))(?:-\d{4}-\d{2}-\d{2})?$/;
const router = /^(?!openrouter\/)[a-z0-9][a-z0-9_.-]*\/[a-z0-9][a-z0-9_.-]*(?::free)?$/i;
export function validModel(provider: Provider, id: string) {
  return id.length <= 200 && (provider === "openai" ? responses : router).test(id);
}

export async function listModels(provider: Provider): Promise<ModelCatalog> {
  const signal = AbortSignal.timeout(10_000);
  const max = 6 * 1024 * 1024;
  let general = false;
  try {
    let payload: unknown;
    try {
      payload = await request(endpoints[provider].models, provider, signal, max);
    } catch (error) {
      // Some OpenRouter installations only expose the general catalogue (public even
      // without a key). Authenticate the key separately; never downgrade on 401/403.
      if (!(error instanceof MissingCatalog) || provider !== "openrouter") throw error;
      const key = await request("https://openrouter.ai/api/v1/key", provider, signal, 64 * 1024);
      z.object({ data: z.object({}) }).parse(key);
      general = true;
      payload = await request("https://openrouter.ai/api/v1/models", provider, signal, max);
    }
    const models = new Map<string, ListedModel>();
    for (const result of listing.parse(payload).data) {
      const parsed = modelSchema.safeParse(result);
      if (!parsed.success) continue;
      const { id, architecture } = parsed.data;
      if (!validModel(provider, id)) continue;
      if (provider === "openrouter" && (!architecture?.input_modalities.includes("text")
        || !architecture.output_modalities.includes("text"))) continue;
      models.set(id, { id, vision: provider === "openai" || !!architecture?.input_modalities.includes("image") });
    }
    return { models: [...models.values()].sort((a, b) => a.id.localeCompare(b.id)), general };
  } catch (error) {
    if (error instanceof AIUnavailableError) throw error;
    throw new AIUnavailableError();
  }
}
