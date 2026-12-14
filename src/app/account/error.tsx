"use client";

import { Button } from "@/components/ui/button";

export default function AccountError({ reset }: { reset: () => void }) {
  return <main className="shop-width grid justify-items-start gap-4 py-12">
    <p role="alert">Не удалось загрузить заявки и профиль.</p>
    <Button onClick={reset}>Повторить</Button>
  </main>;
}
