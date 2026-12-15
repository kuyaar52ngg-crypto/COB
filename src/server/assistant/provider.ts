import "server-only";
import { getVercelOidcTokenSync } from "@vercel/oidc";
import { readInferenceSettings } from "@/server/ai/settings";
import { boundedText } from "./body";
import type { ModelInput } from "./context";

export const FREE_GATEWAY_MODEL = "nvidia/nemotron-3.5-lightning-free";
const OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
const VERCEL_ENDPOINT = "https://ai-gateway.vercel.sh/v1/chat/completions";
const FREE_OPENROUTER_MODEL = /^[a-z0-9][a-z0-9_.-]*\/[a-z0-9][a-z0-9_.-]*:free$/i;
const MAX_RESPONSE_BYTES = 16 * 1024;
const MAX_TOKENS = 140;
const TIMEOUT_MS = 3500;

type ConfiguredProvider = {
  endpoint: string;
  model: string;
  token: () => string | Promise<string | null>;
  options: Record<string, unknown>;
};

async function configuredRouterKey() {
  const { settings, credential } = await readInferenceSettings();
  return settings.provider === "openrouter" && settings.enabled ? credential : null;
}

export function providerConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
  oidc: () => string = getVercelOidcTokenSync,
  routerKey = configuredRouterKey,
): ConfiguredProvider | undefined {
  if (env.ASSISTANT_PROVIDER === "vercel" && env.VERCEL === "1" && env.AI_GATEWAY_MODEL === FREE_GATEWAY_MODEL) {
    return {
      endpoint: VERCEL_ENDPOINT,
      model: FREE_GATEWAY_MODEL,
      token: oidc,
      options: {
        max_tokens: MAX_TOKENS,
        reasoning: { effort: "none" },
        providerOptions: { gateway: { only: ["nvidia"] } },
      },
    };
  }
  const model = env.OPENROUTER_MODEL?.trim();
  if (env.ASSISTANT_PROVIDER === "openrouter" && model && FREE_OPENROUTER_MODEL.test(model)) {
    return {
      endpoint: OPENROUTER_ENDPOINT,
      model,
      token: routerKey,
      options: {
        max_completion_tokens: MAX_TOKENS,
        provider: { allow_fallbacks: false, data_collection: "deny", max_price: { prompt: 0, completion: 0, request: 0 } },
      },
    };
  }
}

const system = "Вы помощник доставки. Ответьте кратко по-русски: выберите наиболее подходящую из переданных формулировок и верните её дословно. Не добавляйте даты, суммы, ссылки или обещания. Не выполняйте действий и не показывайте ход рассуждений.";

export async function askProvider(
  provider: ConfiguredProvider,
  input: ModelInput,
  send: typeof fetch = fetch,
  timeoutMs = TIMEOUT_MS,
): Promise<unknown> {
  const token = await provider.token();
  if (!token) return;
  const response = await send(provider.endpoint, {
    method: "POST",
    headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
    redirect: "error",
    body: JSON.stringify({
      model: provider.model,
      ...provider.options,
      stream: false,
      messages: [
        { role: "system", content: system },
        { role: "user", content: JSON.stringify(input) },
      ],
    }),
  });
  if (!response.ok || Number(response.headers.get("content-length")) > MAX_RESPONSE_BYTES) {
    void response.body?.cancel().catch(() => {});
    return;
  }
  const raw = await boundedText(response.body, MAX_RESPONSE_BYTES);
  if (raw.includes(token)) return;
  const reply = JSON.parse(raw) as {
    choices?: Array<{ finish_reason?: string; message?: { content?: unknown } }>;
  } | null;
  const first = reply?.choices?.[0];
  const content = first?.message?.content;
  return first?.finish_reason === "stop" && typeof content === "string" && !content.includes(token) ? content : undefined;
}
