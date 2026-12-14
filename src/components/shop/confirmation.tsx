import { isStaffRole } from "@/lib/roles";
import { useRouter } from "next/navigation";
import { ReceiptLink } from "./receipt";
import { CheckCircle2, CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDateTime, formatMoney, YAKUTSK } from "@/lib/format";
import type { Confirmation, useCheckout } from "./use-checkout";

const mobileDate = new Intl.DateTimeFormat("ru-RU", { timeZone: YAKUTSK, day: "2-digit", month: "2-digit" });
const brief = { NO_FLIGHTS: "Нет рейсов", NO_SPACE: "Недостаточно места", TOO_LARGE: "Груз слишком велик" };

export function Confirm({ order, role }: { role?: string; order: ReturnType<typeof useCheckout> }) {
  const router = useRouter();
  const { pending, problem, notice, saving, changed, quote, canSubmit } = order;
  const date = pending?.departureAt ?? quote?.flight?.departureAt;
  const total = pending?.totalKop ?? quote?.totals.totalKop;

  return <>
    {notice && <p role="alert" className="text-sm text-[#b45309]">{notice}</p>}
    {(problem || pending) && <div className="text-sm" id="order-problem" tabIndex={-1} role="alert">
      <p className="flex items-start gap-2 font-bold text-[#b45309]"><CircleAlert size={18} className="shrink-0" />
        {problem?.message ?? "Предыдущая отправка не завершена."}
      </p>
      {changed && <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3 font-bold">
        <input type="checkbox" className="size-5 accent-primary" checked={order.accepted}
          onChange={e => order.setAccepted(e.target.checked)} />Принимаю новые условия
      </label>}
      {pending && <div className="mt-2">
        <p>Повторите с прежними именем и контактом. Это не создаст дубликат.</p>
        <p className="mt-2 font-bold">Дата отправления при первой попытке</p>
        <p>{formatDateTime(pending.departureAt)} по Якутску · {formatMoney(pending.totalKop)}</p>
        <Button variant="link" className="px-0" disabled={saving} onClick={() => { order.reset(); order.retry(); }}>Начать новую заявку</Button>
      </div>}
    </div>}
    <div className="shop-submit">
      <div className="min-w-0 text-xs text-muted-foreground lg:hidden">
        <span aria-live="polite">{date ? "Отправление " + mobileDate.format(new Date(date))
          : quote?.reason ? brief[quote.reason] : "Итого"}</span>
        <p className="text-base font-extrabold wrap-anywhere text-foreground">
          <span className="sr-only">Итого </span>{total == null ? "—" : formatMoney(total)}
        </p>
      </div>
      <Button type={role === "customer" ? "submit" : "button"} onClick={role ? undefined : () => router.push("/login?next=/")} disabled={!canSubmit || isStaffRole(role)} className="min-h-12 px-3 lg:w-full lg:text-base">
        {!role ? "Войти для оформления" : isStaffRole(role) ? "Только для заказчика" : saving ? "Отправляем…" : pending ? "Повторить" : "Подтвердить заявку"}
      </Button>
    </div>
  </>;
}

export function Success({ result, start }: { result: Confirmation; start: () => void }) {
  const { receipt, repeated } = result;
  return <main className="shop-width py-12">
    <div className="mx-auto max-w-lg py-6">
      <CheckCircle2 className="mb-5 text-primary" size={48} />
      <h1 id="success" tabIndex={-1} className="text-2xl font-extrabold">{repeated ? "Заявка уже оформлена" : "Заявка подтверждена"}</h1>
      <p className="my-4 text-lg font-bold wrap-anywhere">№ {receipt.number}</p>
      <p className="text-sm text-muted-foreground">Дата отправления</p>
      <p className="font-bold">{formatDateTime(receipt.departureAt)} по Якутску</p>
      <p className="my-5 border-t border-border pt-4 text-xl font-extrabold">Итого {formatMoney(receipt.totalKop)}</p>
      <div id="tracking-slot"><ReceiptLink receipt={receipt} token={result.token} /></div>
      <Button onClick={start}>Новая заявка</Button>
    </div>
  </main>;
}
