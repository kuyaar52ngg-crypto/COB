"use client";

import Link from "next/link";
import type { Receipt } from "@/lib/contracts";
import { ShareLink } from "@/components/tracking/share";

export function createTrackingToken(): string | undefined {
  try {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    // Если расширение недоступно, основное оформление остаётся доступным.
    return undefined;
  }
}

export function ReceiptLink({ receipt, token }: { receipt: Receipt; token?: string }) {
  return <section className="mb-6 grid gap-3 [&_button]:rounded-full">
    {token && receipt.trackingValid && receipt.trackingProof ? <>
      <p className="text-sm text-muted-foreground">Сохраните ссылку. По ней видны только маршрут и история доставки.</p>
      <ShareLink token={token + receipt.trackingProof} allowOpen />
    </> : <p className="text-sm">
      Посмотреть статус и скопировать ссылку можно в разделе{" "}
      <Link href="/track" prefetch={false} className="font-bold text-primary hover:underline">«Отследить груз»</Link>.
    </p>}
  </section>;
}
