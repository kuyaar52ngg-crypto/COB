import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, CalendarDays, Fuel, MapPinned, MessageCircle, SlidersHorizontal } from "lucide-react";
import { isAdmin } from "@/server/access";
import { adminProducts } from "@/server/admin/catalog";
import { Catalog } from "@/components/admin/catalog";

export const metadata = { title: "Управление сайтом | Северный рейс", robots: { index: false } };

const sections = [
  { href: "/admin/delivery", icon: Fuel, title: "Тарифы доставки", note: "Километраж и топливо" },
  { href: "/admin/ai", icon: SlidersHorizontal, title: "Настройки ИИ", note: "Провайдер, ключ и модели" },
  { href: "/dispatcher?tab=directions", icon: MapPinned, title: "Направления", note: "Пункты и доступность" },
  { href: "/dispatcher", icon: CalendarDays, title: "Рейсы и заявки", note: "Расписание, загрузка и статусы" },
  { href: "/staff/assistant", icon: MessageCircle, title: "Помощник", note: "Рабочий чат для команды" },
];

export default async function AdminPage() {
  if (!await isAdmin()) redirect("/login");
  const items = await adminProducts().catch(() => null);
  return <main className="shop-width py-7 sm:py-11">
    <h1 className="shop-title">Управление сайтом</h1>
    <div className="mt-7 grid items-start gap-8 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-12">
      <nav aria-label="Настройки администратора"
        className="grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1 sm:grid-cols-3 lg:grid-cols-1 lg:p-2">
        {sections.map(({ href, icon: Icon, title, note }) => (
          <Link key={href} href={href} prefetch={false}
            className="group flex min-h-14 min-w-0 items-center gap-2 rounded-lg p-2 font-bold hover:bg-white sm:px-3 lg:py-4">
            <Icon size={19} aria-hidden className="shrink-0 text-primary" />
            <span className="min-w-0 text-sm leading-tight">
              {title}<span className="mt-1 hidden text-xs font-medium text-muted-foreground sm:block">{note}</span>
            </span>
            <ArrowUpRight size={16} aria-hidden className="ml-auto hidden shrink-0 text-muted-foreground group-hover:text-primary lg:block" />
          </Link>
        ))}
      </nav>
      {items ? <Catalog items={items} /> : <div>
        <p role="alert">Не удалось загрузить каталог. Остальные разделы доступны в меню.</p>
        <a href="/admin" className="mt-3 inline-block font-bold text-primary underline">Повторить</a>
      </div>}
    </div>
  </main>;
}
