import "server-only";
import { z } from "zod";
import { AIUnavailableError, complete } from "./provider";
import { readInferenceSettings } from "./settings";

export { AIUnavailableError, type Provider } from "./provider";
export { getAISettings } from "./settings";

const maxImage = 2 * 1024 * 1024;
const maxText = 25_000;
const text = z.string().min(1).max(maxText);
const parts = z.array(z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("text"), text }),
  z.strictObject({ type: z.literal("image_url"), image_url: z.strictObject({
    url: z.string().max(Math.ceil(maxImage / 3) * 4 + 32),
  }) }),
])).min(1).max(8);
const message = z.strictObject({
  role: z.enum(["system", "user", "assistant"]), content: z.union([text, parts]),
});
export type AIMessage = z.infer<typeof message>;
export type AIInput = { purpose: "staff" | "admin" | "cargo"; messages: readonly AIMessage[]; signal?: AbortSignal };

function localImage(url: string) {
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(url);
  if (!match) return false;
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length > maxImage || bytes.toString("base64") !== match[2]) return false;
  if (match[1] === "jpeg") return bytes.subarray(0, 3).toString("hex") === "ffd8ff";
  if (match[1] === "png") return bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  return bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
}

function validated({ purpose, messages }: AIInput) {
  const invalid = new AIUnavailableError("INVALID_INPUT");
  if ((purpose !== "staff" && purpose !== "admin" && purpose !== "cargo") || !Array.isArray(messages) || messages.length > 16) throw invalid;
  const input = z.array(message).min(1).safeParse(messages);
  if (!input.success || !input.data.some(m => m.role === "user")) throw invalid;
  let chars = 0, images = 0;
  for (const { role, content } of input.data) {
    if (typeof content === "string") chars += content.length;
    else for (const part of content) {
      if (part.type === "text") chars += part.text.length;
      else if (purpose !== "cargo" || role !== "user" || ++images > 1 || !localImage(part.image_url.url)) throw invalid;
    }
  }
  if (!chars || chars > maxText || (purpose === "cargo" && images !== 1)) throw invalid;
  return input.data;
}

const chatReply = z.object({
  choices: z.array(z.object({ finish_reason: z.literal("stop"), message: z.object({ content: z.string() }) })).length(1),
});
const responsesReply = z.object({
  status: z.literal("completed"),
  output: z.array(z.object({ type: z.string(), content: z.array(z.object({
    type: z.string(), text: z.string().optional(),
  })).optional() })),
});

// Internal gateway. Public handlers enforce role, consent, privacy and request quotas.
// Only plain text is returned; provider payloads, errors and action calls are never forwarded.
export async function runAI(input: AIInput): Promise<string> {
  try {
    const messages = validated(input);
    const { settings: { provider, textModel, visionModel, enabled }, credential } = await readInferenceSettings();
    if (!enabled) throw new AIUnavailableError("DISABLED");
    const model = input.purpose === "cargo" ? visionModel : textModel;
    if (!model || !credential) throw new AIUnavailableError("UNCONFIGURED");

    const timeout = AbortSignal.timeout(12_000);
    const signal = input.signal ? AbortSignal.any([timeout, input.signal]) : timeout;
    signal.throwIfAborted();
    const limit = input.purpose === "cargo" ? 800 : input.purpose === "admin" ? 1500 : 1200;
    let answer: string;
    if (provider === "openai") {
      const response = await complete(provider, credential, {
        model, stream: false, store: false, max_output_tokens: limit,
        ...(model.startsWith("gpt-4") ? {} : { reasoning: { effort: "low" } }),
        input: messages.map(({ role, content }) => ({
          role, content: typeof content === "string" ? content : content.map(part => part.type === "text"
            ? { type: "input_text", text: part.text }
            : { type: "input_image", image_url: part.image_url.url, detail: "auto" }),
        })),
      }, signal);
      answer = responsesReply.parse(response).output.filter(item => item.type === "message")
        .flatMap(item => item.content ?? []).filter(part => part.type === "output_text")
        .map(part => part.text).join("").trim();
    } else {
      const response = await complete(provider, credential, {
        model, stream: false, messages, max_completion_tokens: limit,
        provider: {
          allow_fallbacks: false, data_collection: "deny",
          ...(model.endsWith(":free") ? { max_price: { prompt: 0, completion: 0, request: 0, image: 0 } } : {}),
        },
      }, signal);
      answer = chatReply.parse(response).choices[0].message.content.trim();
    }
    if (!answer || answer.length > 8_000 || answer.includes(credential)) throw new AIUnavailableError();
    return answer;
  } catch (error) {
    if (error instanceof AIUnavailableError) throw error;
    throw new AIUnavailableError();
  }
}
