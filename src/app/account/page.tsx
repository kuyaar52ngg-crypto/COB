import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { cabinet } from "@/lib/roles";
import { auth } from "@/auth";
import { getDb, users } from "@/db";
import { myOrders } from "@/server/account";
import { Profile } from "@/components/account/profile";
import { Cancel } from "@/components/account/cancel";
import { RouteMap } from "@/components/map";
import { DeliveryCost } from "@/components/shop/fuel";
import { Button } from "@/components/ui/button";
import { formatDateTime, formatUnit, formatMoney } from "@/lib/format";

export const metadata = { title: "Мои заявки | COB" };

type Order = Awaited<ReturnType<typeof myOrders>>[number];
const states = { confirmed: "Подтверждена", in_transit: "В пути", delivered: "Доставлена", cancelled: "Отменена" };

function Shipment({ order }: { order: Order }) {
  const { destination, status, number, items } = order;
  return <article className="min-w-0 rounded-[1.5rem] border border-border bg-white/50 p-4 wrap-anywhere sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-2xl font-bold tracking-[-.035em] sm:text-3xl">Якутск → {destination.name}</h3>
      <span className={"rounded-full px-3 py-1.5 text-sm font-bold " +
        (status === "cancelled" ? "bg-muted text-muted-foreground" : "bg-secondary text-primary")}>{states[status]}</span>
    </div>
    <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm font-medium text-muted-foreground">
      <span>{number}</span><span>{formatDateTime(order.departureAt)} по Якутску</span>
    </p>
    <ul className="my-5 grid gap-2 text-sm">
      {items.map((item, index) => <li key={index} className="flex justify-between gap-3">
        <span className="min-w-0 wrap-anywhere">{item.name} · {formatUnit(item.quantity, item.unit)}</span>
        {item.price > 0 && <span>{formatMoney(item.price * item.quantity)}</span>}
      </li>)}
    </ul>
    <div className="mb-6 grid gap-4 rounded-2xl bg-muted p-4 wrap-anywhere sm:p-6">
      <DeliveryCost totals={order} tariff={order.tariff} />
    </div>
    <RouteMap destination={destination} status={status} />
    {status === "confirmed" && order.beforeDeparture && <div className="mt-4"><Cancel number={number} id={order.id} /></div>}
  </article>;
}

export default async function AccountPage() {
  const user = (await auth())?.user;
  if (!user) redirect("/login?next=/account");
  if (user.role !== "customer") redirect(cabinet(user.role));
  const [[account], orders] = await Promise.all([
    getDb().select({ email: users.login }).from(users).where(eq(users.id, user.id)), myOrders(user.id),
  ]);
  const active = orders.filter(o => o.status === "confirmed" || o.status === "in_transit");
  const history = orders.filter(o => o.status === "delivered" || o.status === "cancelled");
  return <main className="shop-width py-9 sm:py-16">
    <h1 className="mb-8 text-[clamp(2.5rem,6vw,5rem)] leading-[1.08] font-bold tracking-[-.055em] lg:mb-12">Мои заявки</h1>
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-12">
      <div className="grid min-w-0 gap-10">
        {!active.length && <div className="grid justify-items-start gap-5 rounded-[1.5rem] border border-dashed border-input/70 p-6 sm:p-9">
          <p className="text-xl font-bold tracking-tight">{history.length ? "Нет активных заявок" : "Заявок пока нет"}</p>
          <Button asChild className="rounded-full"><Link href="/">Оформить доставку</Link></Button>
        </div>}
        {([["Активные", active], ["История", history]] as const).map(([title, rows]) => rows.length > 0 && <section key={title} className="grid min-w-0 gap-5">
          <h2 className="text-xl font-bold tracking-tight">{title}</h2>
          {rows.map(order => <Shipment key={order.id} order={order} />)}
        </section>)}
      </div>
      <Profile name={user.name} email={account.email} />
    </div>
  </main>;
}
