import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdmin } from "@/server/access";
import { hasKey } from "@/server/ai/provider";
import { readAISettings } from "@/server/ai/settings";
import { AISettingsPanel } from "./panel";

export const metadata = { title: "Настройки ИИ | Северный рейс", robots: { index: false } };

export default async function AISettingsPage() {
  if (!await isAdmin()) redirect("/login");
  const settings = await readAISettings().catch(() => null);
  return <main className="shop-width pb-14">
    <Link prefetch={false} href="/admin"
      className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-primary hover:underline">
      <ArrowLeft size={17} /> Управление сайтом
    </Link>
    <h1 className="shop-title my-4">Настройки ИИ</h1>
    <p className="mb-7 max-w-2xl text-muted-foreground">
      Управляйте помощником сотрудников и оценкой груза по фото. Справка для покупателей работает отдельно.
    </p>
    {settings
      ? <AISettingsPanel initial={settings} keys={{ openrouter: hasKey("openrouter"), openai: hasKey("openai") }} />
      : <p role="alert" className="text-destructive">Настройки не загрузились. Проверьте подключение к базе данных.</p>}
  </main>;
}
