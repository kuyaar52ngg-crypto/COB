import type { Result } from "@/lib/contracts";

export async function request<T>(path: "/api/quote" | "/api/orders", body: unknown, signal?: AbortSignal) {
  const deadline = AbortSignal.timeout(20_000);
  const response = await fetch(path, {
    method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body), signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
  });
  const result: Result<T> = await response.json();
  if (typeof result?.ok !== "boolean" || (result.ok ? !result.data : !result.error)) {
    throw new Error("Ответ сервера не распознан.");
  }
  return { result, status: response.status };
}
