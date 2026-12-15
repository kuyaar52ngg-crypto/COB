"use client";

import { Button } from "@/components/ui/button";

export default function AccountError({ reset }: { reset: () => void }) {
  return <main className="shop-width grid justify-items-start gap-4 py-12">
    <h1 className="shop-title">Мои заявки</h1>
    <p role="alert" className="text-destructive">Не удалось загрузить заявки и профиль.</p>
    <Button className="rounded-full" onClick={reset}>Повторить</Button>
  </main>;
}
