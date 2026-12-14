import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { isAdmin } from "@/server/access";
import { deliveryRoutes } from "@/server/pricing/settings";
import { DeliveryEditor } from "./editor";

export const metadata = { title: "Тарифы доставки | Северный рейс" };

export default async function DeliveryPage() {
  if (!await isAdmin()) redirect("/login?next=/admin");
  const routes = await deliveryRoutes();
  return <main className="shop-width pb-16 pt-6 sm:pt-9">
    <Link href="/admin" prefetch={false} className="mb-3 inline-flex min-h-11 items-center gap-1 font-bold text-primary">
      <ChevronLeft size={18} aria-hidden /> Управление сайтом
    </Link>
    <h1 className="shop-title">Тарифы доставки</h1>
    <p className="mt-3 mb-8 text-muted-foreground">Настройки действуют для новых расчётов. Суммы оформленных заявок не изменятся.</p>
    {routes.length ? <DeliveryEditor routes={routes} /> : <p>Добавьте направление, чтобы настроить тариф.</p>}
  </main>;
}
