"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Result } from "@/lib/contracts";

export function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return <label className="grid min-w-0 content-start gap-1.5 text-sm font-bold">
    <span>{label}</span>
    {children}
    {error && <span className="text-sm font-semibold text-destructive">{error}</span>}
  </label>;
}

export function Alert({ message }: { message?: string }) {
  return message && <p role="alert" className="my-2 flex min-w-0 gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold wrap-anywhere text-destructive">
    <TriangleAlert className="shrink-0" size={18} />{message}
  </p>;
}

export function Pages({ page, pages, change }: { page: number; pages: number; change: (page: number) => void }) {
  if (pages <= 1) return null;
  return <nav aria-label="Страницы" className="flex items-center justify-center gap-4 pt-6 text-sm font-bold">
    <Button variant="outline" className="rounded-full" size="icon" aria-label="Предыдущая страница" disabled={page <= 1}
      onClick={() => change(page - 1)}><ChevronLeft size={19} /></Button>
    {page} из {pages}
    <Button variant="outline" className="rounded-full" size="icon" aria-label="Следующая страница" disabled={page >= pages}
      onClick={() => change(page + 1)}><ChevronRight size={19} /></Button>
  </nav>;
}

export async function api<T>(path: string, body?: object, method = "POST", signal?: AbortSignal): Promise<Result<T>> {
  try {
    const response = await fetch("/api/dispatcher/" + path, {
      cache: "no-store", signal,
      ...(body && { method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
    });
    if (response.status === 401) window.location.replace("/dispatcher/login?expired=1");
    return await response.json();
  } catch {
    return { ok: false, error: { code: "NETWORK", message: "Нет ответа сервера. Проверьте соединение и обновите список." } };
  }
}

// Ответ предыдущего фильтра не должен подменять текущую страницу.
export function useList<T>(path: string | null, version: number) {
  const [loaded, setLoaded] = useState<{ path: string; version: number; result: Result<T> }>();
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api<T>(path, undefined, "GET", controller.signal).then(result => {
      if (!controller.signal.aborted) setLoaded({ path, version, result });
    });
    return () => controller.abort();
  }, [path, version]);
  const current = loaded?.path === path ? loaded : undefined;
  return {
    data: current?.result.ok ? current.result.data : undefined,
    error: current?.result.ok === false ? current.result.error.message : undefined,
    loading: current?.version !== version,
  };
}
