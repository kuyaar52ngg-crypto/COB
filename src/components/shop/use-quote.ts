import { useEffect, useState } from "react";
import type { Cart, Issue, Quote } from "@/lib/contracts";
import { request } from "@/lib/shop/api";

export function useQuote(cart: Cart) {
  const [state, setState] = useState<{ cart: Cart; quote?: Quote; issue?: Issue }>();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!cart.items.length || !cart.directionId) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const { signal } = controller;
      try {
        const { result } = await request<Quote>("/api/quote", cart, signal);
        if (!signal.aborted) setState(result.ok ? { cart, quote: result.data } : { cart, issue: result.error });
      } catch {
        if (!signal.aborted) setState({ cart, issue: { code: "NETWORK", message: "Не удалось рассчитать доставку." } });
      }
    }, 160);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [cart, version]);

  return {
    quote: state?.cart === cart ? state.quote : undefined,
    issue: state?.cart === cart ? state.issue : undefined,
    retry() { setState(undefined); setVersion(n => n + 1); },
    replace(quote: Quote) { setState({ cart, quote }); },
  };
}
