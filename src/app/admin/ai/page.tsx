import { SettingsHeading } from "@/components/admin/settings-heading";
import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdmin } from "@/server/access";
import { getCredentialStatus } from "@/server/ai/vault";
import { readAISettings } from "@/server/ai/settings";
import { AISettingsPanel } from "./panel";

export const metadata = { title: "Настройки ИИ | COB", robots: { index: false } };

export default async function AISettingsPage() {
  if (!await isAdmin()) redirect("/login");
  const data = await Promise.all([readAISettings(), getCredentialStatus()]).catch(() => null);
  return <main className="shop-width pt-4 pb-16 sm:pt-6">
    <SettingsHeading title="Настройки ИИ">
      Подключите провайдера для помощника сотрудников, <Link prefetch={false} href="/admin/agent" className="text-primary underline underline-offset-4">ИИ-агента</Link> и оценки груза по фото. Справка для покупателей работает отдельно.
    </SettingsHeading>
    {data
      ? <AISettingsPanel initial={data[0]} initialKeys={data[1]} />
      : <p role="alert" className="text-destructive">Настройки не загрузились. Проверьте подключение к базе данных.</p>}
  </main>;
}
