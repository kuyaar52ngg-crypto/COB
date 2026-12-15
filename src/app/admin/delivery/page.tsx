import { SettingsHeading } from "@/components/admin/settings-heading";
import { redirect } from "next/navigation";
import { isAdmin } from "@/server/access";
import { deliveryRoutes } from "@/server/pricing/settings";
import { DeliveryEditor } from "./editor";

export const metadata = { title: "Тарифы доставки | COB", robots: { index: false } };

export default async function DeliveryPage() {
  if (!await isAdmin()) redirect("/login?next=/admin");
  const routes = await deliveryRoutes();
  return <main className="shop-width pt-4 pb-16 sm:pt-6">
    <SettingsHeading title="Тарифы доставки">
      Настройки действуют для новых расчётов. Суммы оформленных заявок не изменятся.
    </SettingsHeading>
    {routes.length ? <DeliveryEditor routes={routes} /> : <p>Добавьте направление, чтобы настроить тариф.</p>}
  </main>;
}
