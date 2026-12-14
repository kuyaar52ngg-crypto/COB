import "server-only";
import type { z } from "zod";
import { auth } from "@/auth";
import type { Result } from "@/lib/contracts";
import { isStaffRole, type UserRole } from "@/lib/roles";

export async function isAdmin() {
  return (await auth())?.user?.role === "admin";
}

export async function isStaff() {
  return isStaffRole((await auth())?.user?.role);
}

export function sameOrigin(request: Request) {
  const url = new URL(request.url);
  const protocol = process.env.VERCEL ? "https:" : url.protocol;
  return request.headers.get("origin") === `${protocol}//${request.headers.get("host") ?? url.host}`;
}

const statuses: Record<string, number> = {
  VALIDATION: 422, UNAUTHORIZED: 401, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409, RATE_LIMIT: 429,
};
function reply(result: Result<unknown>) {
  return Response.json(result, {
    status: result.ok ? 200 : statuses[result.error.code] ?? 503,
    headers: { "Cache-Control": "private, no-store" },
  });
}

async function readInput(request: Request) {
  if (request.method === "GET") return Object.fromEntries(new URL(request.url).searchParams);
  if (!/^application\/json(?:;|$)/i.test(request.headers.get("content-type") ?? "")) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let size = 0;
  let body = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 8192) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(body + decoder.decode()) as unknown;
  } catch {
    return null;
  }
}

type Access = UserRole | "public";

export function dispatcherRequest<T>(
  request: Request, schema: z.ZodType<T>, action: (input: T) => Promise<Result<unknown>>,
) {
  return formRequest("dispatcher", request, schema, action);
}

export async function formRequest<T>(
  access: Access, request: Request, schema: z.ZodType<T>, action: (input: T, id: string) => Promise<Result<unknown>>,
) {
  try {
    const user = access === "public" ? null : (await auth())?.user;
    if (access !== "public" && !user) {
      return reply({ ok: false, error: { code: "UNAUTHORIZED", message: "Войдите в кабинет заново." } });
    }
    if (user && (access === "dispatcher" ? !isStaffRole(user.role) : user.role !== access)) {
      return reply({ ok: false, error: { code: "FORBIDDEN", message: "Нет доступа к этой операции." } });
    }
    if (request.method !== "GET" && !sameOrigin(request)) {
      return reply({ ok: false, error: { code: "FORBIDDEN", message: "Проверьте адрес сайта." } });
    }
    const parsed = schema.safeParse(await readInput(request));
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        if (issue.path.length) fields[String(issue.path[0])] = issue.message;
      }
      return reply({ ok: false, error: { code: "VALIDATION", message: "Проверьте данные формы.", fields } });
    }
    return reply(await action(parsed.data, user?.id ?? ""));
  } catch {
    return reply({ ok: false, error: { code: "UNAVAILABLE", message: "Сервис недоступен. Повторите попытку." } });
  }
}
