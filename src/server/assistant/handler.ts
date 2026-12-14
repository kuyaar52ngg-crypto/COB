import "server-only";
import { z } from "zod";
import { MAX_QUESTION_LENGTH, localHelp, type AssistantAnswer } from "@/components/assistant/topics";
import { checkRateLimit } from "@/server/limits";
import { OrderError } from "@/server/orders/error";
import { BodyTooLarge, boundedText } from "./body";
import { localAnswer, modelInput, previewOrder, topicFor, validatedPhrase } from "./context";
import { askProvider, providerConfig } from "./provider";

const MAX_BODY_BYTES = 64 * 1024;
const questionSchema = z.object({
  question: z.string().max(MAX_QUESTION_LENGTH, "Сократите вопрос до 500 знаков.").trim().min(1, "Напишите вопрос."),
  cart: z.unknown().optional(),
});
const windowMs = 60_000;

async function requestInput(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  const vercel = process.env.VERCEL === "1";
  const protocol = vercel ? "https:" : url.protocol;
  if (request.headers.get("origin") !== protocol + "//" + host) {
    throw new OrderError(403, { code: "FORBIDDEN", message: "Задайте вопрос на сайте сервиса." });
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new OrderError(415, { code: "VALIDATION", message: "Ожидается запрос в формате JSON." });
  }
  const address = (vercel ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() : null) || "local";
  if (!await checkRateLimit("assistant:request", address, 30, windowMs)) {
    throw new OrderError(429, { code: "RATE_LIMIT", message: "Слишком много вопросов. Попробуйте через минуту." });
  }
  const tooLarge = () => new OrderError(413, { code: "VALIDATION", message: "В запросе слишком много данных." });
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) throw tooLarge();

  let body: unknown;
  try {
    body = JSON.parse(await boundedText(request.body, MAX_BODY_BYTES), (key, value: unknown, context?: { source?: string }) => {
      if (key === "quantity" && typeof value === "number" && !/^\d+$/u.test(context?.source ?? "")) return null;
      return value;
    });
  } catch (error) {
    if (error instanceof BodyTooLarge) throw tooLarge();
    throw new OrderError(400, { code: "VALIDATION", message: "Не удалось прочитать вопрос." });
  }
  return { address, ...questionSchema.parse(body) };
}

export async function answerAssistant(request: Request): Promise<AssistantAnswer> {
  const { address, question, cart } = await requestInput(request);
  const topic = topicFor(question);
  if (!topic) return localHelp();

  // Ошибка расчёта не выключает справку, но и не позволяет подставить клиентские итоги.
  const preview = topic !== "cargo" ? await previewOrder(cart).catch(() => undefined) : undefined;
  const fallback = localAnswer(topic, preview);
  const provider = providerConfig();
  if (!provider) return fallback;
  try {
    const allowed = await checkRateLimit("assistant:provider", address, 6, windowMs)
      && await checkRateLimit("assistant:provider:global", "shared", 40, windowMs);
    if (!allowed) return fallback;
    const input = modelInput(topic, preview);
    const phrase = validatedPhrase(await askProvider(provider, input), input);
    return phrase ? { ...fallback, source: "ai", text: phrase } : fallback;
  } catch {
    // Не логируем тело запроса, ключ или ответ стороннего сервиса.
    return fallback;
  }
}
