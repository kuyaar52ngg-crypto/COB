import { SettingsHeading } from "@/components/admin/settings-heading";

export default function Loading() {
  return <main className="shop-width pt-4 pb-16 sm:pt-6">
    <SettingsHeading title="ИИ-агент">
      Подготовьте рейс или товар по текстовому запросу.
    </SettingsHeading>
    <p role="status" className="rounded-2xl border border-border bg-white/60 p-4 font-semibold text-muted-foreground sm:p-6">
      Проверяем доступность агента…
    </p>
  </main>;
}
