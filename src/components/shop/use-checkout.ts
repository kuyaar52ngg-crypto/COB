import { createTrackingToken } from "./receipt";
import { type FormEvent, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { Cart, ConfirmInput, Issue, Receipt } from "@/lib/contracts";
import { contactSchema } from "@/lib/order";
import { request } from "@/lib/shop/api";
import { type Pending, writePending } from "@/lib/shop/storage";
import { useQuote } from "./use-quote";

type Contact = Pick<ConfirmInput, "name" | "contactKind" | "contact">;
export type Confirmation = { receipt: Receipt; repeated: boolean; token?: string };

export function useCheckout(cart: Cart, success: (result: Confirmation) => void) {
  const calculation = useQuote(cart);
  const { quote } = calculation;
  const [pending, setPending] = useState<Pending>();
  const [problem, setProblem] = useState<Issue>();
  const [accepted, setAccepted] = useState(false);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const [notice, setNotice] = useState<string>();
  const form = useForm<Contact>({
    resolver: zodResolver(contactSchema), defaultValues: { name: "", contact: "", contactKind: "phone" },
  });
  const changed = problem?.code === "OFFER_CHANGED" && !!problem.quote?.offer;
  const canSubmit = !saving && (!!pending || (!!quote?.offer && !!quote.flight && (!changed || accepted)));

  function reset() {
    setProblem(undefined);
    setAccepted(false);
    setPending(undefined);
    setNotice(writePending());
  }

  const submit = (event: FormEvent<HTMLFormElement>) => form.handleSubmit(async contact => {
    if (!canSubmit || lock.current) return;
    const attempt = pending ?? (quote?.offer && quote.flight ? {
      key: crypto.randomUUID(), trackingToken: createTrackingToken(), cart, offer: quote.offer,
      totalKop: quote.totals.totalKop, departureAt: quote.flight.departureAt,
    } : undefined);
    if (!attempt) return;
    lock.current = true;
    setSaving(true);
    setNotice(writePending(attempt));
    setProblem(undefined);
    try {
      const { result, status } = await request<Receipt>("/api/orders", {
        ...attempt.cart, ...contact, key: attempt.key, trackingToken: attempt.trackingToken, offer: attempt.offer,
      } satisfies ConfirmInput);
      if (result.ok) {
        reset();
        form.reset();
        success({ receipt: result.data, repeated: status === 200, token: result.data.trackingValid ? attempt.trackingToken : undefined });
        return;
      }
      const { error } = result;
      if (status === 401) {
        if (!pending) reset();
        window.location.replace("/login?next=/");
        return;
      }
      if (status >= 500 || error.code === "KEY_CONFLICT" || (pending && !error.quote)) {
        setPending(attempt);
      } else {
        reset();
        if (error.quote) calculation.replace(error.quote);
        else if (error.code === "OFFER_CHANGED" || error.code === "NO_SPACE") calculation.retry();
      }
      setProblem(error);
      const invalid = (["name", "contact"] as const).filter(field => error.fields?.[field]);
      for (const field of invalid) form.setError(field, { message: error.fields?.[field] });
      requestAnimationFrame(() => {
        if (invalid.length) form.setFocus(invalid[0]);
        else document.getElementById("order-problem")?.focus();
      });
    } catch {
      setPending(attempt);
      setProblem({ code: "NETWORK", message: "Ответ не получен. Повторите отправку с теми же данными." });
      requestAnimationFrame(() => document.getElementById("order-problem")?.focus());
    } finally {
      lock.current = false;
      setSaving(false);
    }
  })(event);

  return {
    ...calculation, form, pending, setPending, saving, submit, canSubmit, changed, problem, notice,
    accepted, setAccepted, reset, locked: saving || !!pending,
  };
}
