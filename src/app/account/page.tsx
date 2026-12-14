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
import { FuelRows } from "@/components/shop/fuel";
import { Button } from "@/components/ui/button";
import { formatDateTime, formatUnit, formatVolume, formatWeight, formatMoney } from "@/lib/format";

export const metadata = { title: "Мои заявки | Северный рейс" };

type Order = Awaited<ReturnType<typeof myOrders>>[number];
const states = { confirmed: "Подтверждена", in_transit: "В пути", delivered: "Доставлена", cancelled: "Отменена" };

function Shipment({ order }: { order: Order }) {
  const { destination, status, number, items, byWeightKop, byVolumeKop } = order;
  const basis = byWeightKop === byVolumeKop ? "суммы равны" : byWeightKop > byVolumeKop ? "по весу" : "по объёму";
  return <article className="min-w-0 border-t border-border py-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-xl font-bold">Якутск → {destination.name}</h3>
      <span className="text-sm font-semibold text-primary">{states[status]}</span>
    </div>
    <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
      <span>{number}</span><span>{formatDateTime(order.departureAt)} по Якутску</span>
    </p>
    <ul className="my-5 grid gap-2 text-sm">
      {items.map((item, index) => <li key={index} className="flex justify-between gap-3">
        <span className="min-w-0 wrap-anywhere">{item.name} · {formatUnit(item.quantity, item.unit)}</span>
        {item.price > 0 && <span>{formatMoney(item.price * item.quantity)}</span>}
      </li>)}
    </ul>
    <dl className="mb-5 grid gap-2 border-y border-border py-4 text-sm [&>div]:flex [&>div]:justify-between [&>div]:gap-3 [&_dd]:text-right">
      <div><dt>Продукты</dt><dd>{formatMoney(order.goodsKop)}</dd></div>
      <div><dt>По весу · {formatWeight(order.weightG)}{order.tariff ? " с топливом" : " × 100 ₽/кг"}</dt><dd>{formatMoney(byWeightKop)}</dd></div>
      <div><dt>По объёму · {formatVolume(order.volumeCm3)}{order.tariff ? " с топливом" : " × 25 000 ₽/м³"}</dt><dd>{formatMoney(byVolumeKop)}</dd></div>
      {order.tariff && <FuelRows tariff={order.tariff} shippingKop={order.shippingKop} />}
      <div><dt>Доставка ({basis})</dt><dd>{formatMoney(order.shippingKop)}</dd></div>
      <div className="mt-1 text-lg font-bold"><dt>Итого</dt><dd>{formatMoney(order.totalKop)}</dd></div>
    </dl>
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
  return <main className="shop-width py-9 sm:py-12">
    <h1 className="mb-8 text-3xl font-bold tracking-tight sm:text-4xl">Мои заявки</h1>
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_310px] lg:gap-16">
      <div className="min-w-0">
        {!active.length && <div className="grid justify-items-start gap-5 border-t border-border py-7">
          <p>{history.length ? "Нет активных заявок" : "Заявок пока нет"}</p>
          <Button asChild className="rounded-lg"><Link href="/">Оформить доставку</Link></Button>
        </div>}
        {([["Активные", active], ["История", history]] as const).map(([title, rows]) => rows.length > 0 && <section key={title}>
          <h2 className="mb-4 text-xl font-bold">{title}</h2>
          {rows.map(order => <Shipment key={order.id} order={order} />)}
        </section>)}
      </div>
      <Profile name={user.name} email={account.email} />
    </div>
  </main>;
}
