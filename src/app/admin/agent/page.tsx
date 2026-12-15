import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, CalendarDays, MapPin, Package, Sparkles } from "lucide-react";
import { and, asc, count, eq, gt, sql } from "drizzle-orm";
import { AgentWorkspace } from "@/components/admin/agent/workspace";
import { SettingsHeading } from "@/components/admin/settings-heading";
import { directions, flights, getDb, products } from "@/db";
import { addDays, formatDateTime, yakutskDate } from "@/lib/format";
import { isAdmin } from "@/server/access";
import { getAISettings } from "@/server/ai";

export const metadata = { title: "ИИ-агент | COB", robots: { index: false, follow: false } };

const panel = "min-w-0 rounded-2xl border border-border bg-white/60";
const link = "inline-flex min-h-11 items-center gap-2 rounded-xl text-sm font-bold text-primary hover:underline";

async function liveContext() {
  const db = getDb();
  const [active, [next], [catalog]] = await Promise.all([
    db.select({ id: directions.id, name: directions.name, district: directions.district })
      .from(directions).where(eq(directions.active, true)).orderBy(asc(directions.name)),
    db.select({ destination: directions.name, at: flights.departureAt })
      .from(flights).innerJoin(directions, eq(flights.directionId, directions.id))
      .where(and(eq(flights.open, true), eq(directions.active, true), gt(flights.departureAt, sql`statement_timestamp()`)))
      .orderBy(asc(flights.departureAt), asc(flights.id)).limit(1),
    db.select({ total: count(), visible: sql<number>`(count(*) filter (where ${products.available}))::int` }).from(products),
  ]);
  return { active, next, catalog };
}

function ContextTray({ context }: { context: Awaited<ReturnType<typeof liveContext>> | null }) {
  return <section aria-labelledby="agent-context" className={panel + " mt-5 p-4 sm:p-6"}>
    <h2 id="agent-context" className="text-xl font-extrabold tracking-tight">Сейчас в COB</h2>
    {context ? <dl className="mt-3 grid gap-4 text-sm sm:grid-cols-3 sm:gap-5">
      <div className="min-w-0">
        <dt className="flex items-center gap-2 font-bold text-muted-foreground"><MapPin size={16} aria-hidden />Активные направления</dt>
        <dd className="mt-1">
          <span className="block text-lg font-extrabold">{context.active.length}</span>
          <Link href="/dispatcher?tab=directions" prefetch={false} className={link}>Направления <ArrowUpRight size={15} aria-hidden /></Link>
        </dd>
      </div>
      <div className="min-w-0 border-t border-border pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5">
        <dt className="flex items-center gap-2 font-bold text-muted-foreground"><CalendarDays size={16} aria-hidden />Ближайший открытый рейс</dt>
        <dd className="mt-1 font-bold wrap-anywhere"><div>{context.next ? <>
          {context.next.destination} · <time dateTime={context.next.at.toISOString()}>{formatDateTime(context.next.at)}</time>
          <span className="block text-xs font-medium text-muted-foreground">Время по Якутску</span>
        </> : "Нет запланированных рейсов"}</div>
          <Link href="/dispatcher" prefetch={false} className={link}>Расписание <ArrowUpRight size={15} aria-hidden /></Link>
        </dd>
      </div>
      <div className="min-w-0 border-t border-border pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5">
        <dt className="flex items-center gap-2 font-bold text-muted-foreground"><Package size={16} aria-hidden />Товары на витрине</dt>
        <dd className="mt-1">
          <span className="block text-lg font-extrabold">{context.catalog.visible} из {context.catalog.total}</span>
          <Link href="/admin#admin-products" prefetch={false} className={link}>Каталог <ArrowUpRight size={15} aria-hidden /></Link>
        </dd>
      </div>
    </dl> : <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Не удалось получить список направлений, расписание и каталог.</p>}
  </section>;
}

export default async function AgentPage() {
  if (!await isAdmin()) redirect("/login");
  const [settings, context] = await Promise.all([
    getAISettings().catch(() => null),
    liveContext().catch(() => null),
  ]);
  const provider = settings?.provider === "openai" ? "OpenAI" : "OpenRouter";
  const blocked = !settings ? {
    title: "Статус ИИ недоступен", note: "Обновите страницу или проверьте раздел настроек ИИ.",
  } : !settings.configured ? {
    title: "Нет ключа провайдера", note: `Сохраните ключ ${provider} в настройках ИИ, выберите текстовую модель и включите ИИ.`,
  } : !settings.textModel ? {
    title: "Не выбрана текстовая модель", note: "Выберите и сохраните текстовую модель в настройках ИИ, затем включите ИИ.",
  } : !settings.enabled ? {
    title: "ИИ выключен", note: "Включите ИИ в настройках, чтобы агент мог подготовить черновик.",
  } : null;
  const example = context?.active.find(route => route.name === "Чокурдах") ?? context?.active[0];
  const flightExample = example ? `Создай рейс из Якутска в пункт «${example.name}», ${addDays(yakutskDate(new Date()), 28)} в 10:00 по Якутску.` : null;

  return <main className="shop-width pt-4 pb-16 sm:pt-6">
    <SettingsHeading title="ИИ-агент">
      Подготовьте рейс или товар по текстовому запросу. Проверьте черновик и подтвердите создание, чтобы запись появилась в COB.
    </SettingsHeading>
    <div className={panel + " mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2.5 sm:px-6"}>
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-secondary text-primary">
          <Sparkles size={18} aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-extrabold">{blocked ? "Агент не готов к работе" : "Агент готов к работе"}</p>
          {!blocked && <p className="text-xs font-semibold wrap-anywhere text-muted-foreground">{provider} · {settings?.textModel}</p>}
        </div>
      </div>
      <Link href="/admin/ai" prefetch={false} className={link}>Настройки ИИ <ArrowUpRight size={16} aria-hidden /></Link>
    </div>
    {blocked ? <section aria-labelledby="agent-blocked" className={panel + " p-4 sm:p-6"}>
      <h2 id="agent-blocked" className="text-xl font-extrabold tracking-tight sm:text-2xl">{blocked.title}</h2>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">{blocked.note}</p>
      <p className="mt-3 text-sm">Рейсы и товары по-прежнему можно добавлять вручную.</p>
      <div className="mt-2 flex flex-wrap gap-x-5">
        <Link href="/dispatcher" prefetch={false} className={link}>Создать рейс вручную <ArrowUpRight size={15} aria-hidden /></Link>
        <Link href="/admin#admin-products" prefetch={false} className={link}>Добавить товар вручную <ArrowUpRight size={15} aria-hidden /></Link>
      </div>
    </section> : <AgentWorkspace flightExample={flightExample} directions={context?.active ?? []} />}
    <ContextTray context={context} />
  </main>;
}
