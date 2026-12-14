import "server-only";
import { z } from "zod";
import type { Result } from "@/lib/contracts";
import { checkRateLimit } from "@/server/limits";
import { OrderError } from "./error";

const maxBytes = 128 * 1024;

function response<T>(body: Result<T>, status: number) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function respond<T>(operation: () => Promise<{ data: T; status?: number }>) {
  try {
    const { data, status } = await operation();
    return response({ ok: true, data }, status ?? 200);
  } catch (error) {
    if (error instanceof OrderError) return response({ ok: false, error: error.issue }, error.status);
    if (error instanceof z.ZodError) {
      const fields: Record<string, string> = {};
      for (const issue of error.issues.slice(0, 100)) {
        fields[issue.path.join(".") || "form"] ??= issue.message;
      }
      return response({ ok: false, error: {
        code: "VALIDATION", message: "Проверьте заполненные поля.", fields,
      } }, 422);
    }
    return response({ ok: false, error: {
      code: "UNAVAILABLE", message: "Сервис временно недоступен. Повторите попытку чуть позже.",
    } }, 503);
  }
}

const limits = { catalog: 120, quote: 120, orders: 20 };

export async function limit(request: Request, scope: keyof typeof limits) {
  const address = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for") : null;
  if (!await checkRateLimit(scope, address || "local", limits[scope], 60_000)) {
    throw new OrderError(429, { code: "RATE_LIMIT", message: "Слишком много запросов. Повторите через минуту." });
  }
}

export async function readBody(request: Request, scope: "orders" | "quote"): Promise<unknown> {
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  const protocol = process.env.VERCEL === "1" ? "https:" : url.protocol;
  if (request.headers.get("origin") !== protocol + "//" + host) {
    throw new OrderError(403, { code: "FORBIDDEN", message: "Откройте форму на сайте сервиса." });
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new OrderError(415, { code: "VALIDATION", message: "Ожидается заявка в формате JSON." });
  }
  await limit(request, scope);
  const tooLarge = new OrderError(413, { code: "VALIDATION", message: "Слишком много данных. Сократите заявку." });
  if (Number(request.headers.get("content-length")) > maxBytes) throw tooLarge;
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw tooLarge;
    }
    chunks.push(value);
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
    // JSON.parse иначе превращает, например, 2.00000000000000001 в целое 2.
    return JSON.parse(text, (key: string, value: unknown, context?: { source?: string }) => {
      if (key === "quantity" && typeof value === "number" && !/^\d+$/.test(context?.source ?? "")) return null;
      return value;
    });
  } catch {
    throw new OrderError(400, { code: "VALIDATION", message: "Не удалось прочитать заявку. Проверьте формат JSON." });
  }
}
