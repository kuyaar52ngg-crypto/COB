import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, CalendarDays, Fuel, MapPinned, MessageCircle, SlidersHorizontal, Sparkles } from "lucide-react";
import { isAdmin } from "@/server/access";
import { adminProducts } from "@/server/admin/catalog";
import { Catalog } from "@/components/admin/catalog";

export const metadata = { title: "Управление сайтом | COB", robots: { index: false } };

const sections = [
  { href: "/admin/agent", icon: Sparkles, title: "ИИ-агент", note: "Новые рейсы и товары", featured: true },
  { href: "/admin/delivery", icon: Fuel, title: "Тарифы доставки", note: "Километраж и топливо" },
  { href: "/admin/ai", icon: SlidersHorizontal, title: "Настройки ИИ", note: "Провайдер, ключ и модели" },
  { href: "/dispatcher?tab=directions", icon: MapPinned, title: "Направления", note: "Пункты и доступность" },
  { href: "/dispatcher", icon: CalendarDays, title: "Рейсы и заявки", note: "Расписание, загрузка и статусы" },
  { href: "/staff/assistant", icon: MessageCircle, title: "Помощник", note: "Рабочий чат для команды" },
];

export default async function AdminPage() {
  if (!await isAdmin()) redirect("/login");
  const items = await adminProducts().catch(() => null);
  return <main className="shop-width pt-8 pb-16 sm:pt-12">
    <h1 className="shop-title">Управление сайтом</h1>
    <div className="mt-6 grid items-start gap-8 border-t border-border pt-5 sm:mt-9 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-14 lg:pt-8">
      <nav aria-label="Настройки администратора"
        className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-1 lg:gap-2">
        {sections.map(({ href, icon: Icon, title, note, featured }) => (
          <Link key={href} href={href} prefetch={false}
            className={"group flex min-h-14 min-w-0 items-center gap-2 rounded-2xl border p-2.5 font-bold hover:border-primary/50 hover:bg-secondary focus-visible:bg-secondary motion-safe:transition-colors sm:gap-3 sm:p-4 " +
              (featured ? "border-primary/35 bg-secondary" : "border-border bg-white/50")}>
            <Icon size={18} aria-hidden className="shrink-0 text-primary max-[370px]:hidden" />
            <span className="min-w-0 text-sm leading-tight wrap-anywhere">
              {title}<span className="mt-1 hidden text-xs font-medium text-muted-foreground sm:block">{note}</span>
            </span>
            <ArrowUpRight size={16} aria-hidden className="ml-auto hidden shrink-0 text-muted-foreground group-hover:text-primary motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5 lg:block" />
          </Link>
        ))}
      </nav>
      {items ? <Catalog items={items} /> : <div className="rounded-2xl border border-border bg-white/50 p-5">
        <p role="alert">Не удалось загрузить каталог. Остальные разделы доступны в меню.</p>
        <a href="/admin" className="mt-3 inline-flex min-h-11 items-center font-bold text-primary underline">Повторить</a>
      </div>}
    </div>
  </main>;
}
