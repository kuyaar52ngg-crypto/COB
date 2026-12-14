import "server-only";
import { localHelp, topics, type AssistantAnswer, type Topic } from "@/components/assistant/topics";
import { getDb } from "@/db";
import type { Cart, Quote } from "@/lib/contracts";
import { formatDateTime, formatMoney, formatVolume, formatWeight } from "@/lib/format";
import { cartSchema, MAX_ITEMS, pickFlight } from "@/lib/order";
import { readOptions, schedule } from "@/server/orders/catalog";
import { priceCart } from "@/server/orders/quote";

export type Preview = Pick<Quote, "totals" | "flight" | "reason" | "skipped" | "tariff">;

export function topicFor(question: string): Topic | undefined {
  const words = question.toLowerCase().replaceAll("ё", "е").match(/\p{L}+/gu) ?? [];
  const has = (...stems: string[]) => words.some(word => stems.some(stem => word.startsWith(stem)));
  if (has("добав", "указ", "полож", "внес", "впис", "ввести", "свой", "свою", "своего", "собственн")
    && has("груз", "коробк", "упаковк", "посылк")) return "cargo";
  if (has("тариф", "стоимост", "дорог", "посчит", "расчет", "рассчит") || has("цен", "стоит", "счит") && has("достав", "перевоз")) {
    return "fare";
  }
  if (has("рейс", "расписан", "отправл") || has("когда", "дат") && has("достав", "уед", "отправ")) {
    return "flight";
  }
}

export async function previewOrder(value: unknown): Promise<Preview | undefined> {
  if (!value || typeof value !== "object") return;
  const { directionId, items } = value as { directionId?: unknown; items?: unknown };
  if (!Array.isArray(items) || !items.length || items.length > MAX_ITEMS) return;
  const cart = cartSchema.safeParse({
    directionId,
    items: items.map(item => item?.kind === "custom" ? {
      kind: "custom",
      name: "Своя упаковка",
      weightKg: item.weightKg,
      estimate: item.estimate,
      quantity: item.quantity,
    } : item),
  });
  if (!cart.success) return;
  return previewCart(cart.data);
}

// Та же доменная логика, что у /api/quote, без выпуска оферты и без записей в заказ.
function previewCart(cart: Cart): Promise<Preview> {
  return getDb().transaction(async tx => {
    const { totals, direction, tariff } = await priceCart(tx, cart);
    return { totals, tariff, ...pickFlight(totals, await schedule(tx, direction.id)) };
  }, readOptions);
}

function shortage(quote: Preview) {
  if (!quote.skipped) return;
  return {
    weightG: Math.max(0, quote.totals.weightG - quote.skipped.remainingG),
    volumeCm3: Math.max(0, quote.totals.volumeCm3 - quote.skipped.remainingCm3),
  };
}

export function localAnswer(topic: Topic, quote?: Preview): AssistantAnswer {
  const answer = localHelp(topic);
  if (topic === "cargo") return answer;
  if (!quote) return { ...answer, detail: "Чтобы проверить конкретную заявку, добавьте товары или свой груз и посмотрите расчёт." };
  if (topic === "fare") {
    const { byWeightKop, byVolumeKop, shippingKop, totalKop } = quote.totals;
    return {
      ...answer,
      detail: "По весу: " + formatMoney(byWeightKop) + "; по объёму: " + formatMoney(byVolumeKop)
        + ". Доставка: " + formatMoney(shippingKop)
        + (quote.tariff ? ", включая топливо на " + quote.tariff.distanceKm + " км: " + formatMoney(quote.tariff.fuelKop) : "")
        + ". Всего с товарами: " + formatMoney(totalKop) + ".",
    };
  }

  const missing = shortage(quote);
  const causes = [
    missing?.weightG ? formatWeight(missing.weightG) + " по весу" : null,
    missing?.volumeCm3 ? formatVolume(missing.volumeCm3) + " по объёму" : null,
  ].filter(Boolean);
  const reason = causes.length ? "На ближайшем рейсе не хватает " + causes.join(" и ") + ". " : "";
  if (quote.flight) return {
    ...answer,
    detail: reason + "Предложенная отправка: " + formatDateTime(quote.flight.departureAt) + " по Якутску. Место ещё не забронировано.",
  };
  const nextStep = {
    NO_FLIGHTS: "Для этого направления нет запланированных рейсов.",
    NO_SPACE: "На запланированных рейсах места нет. Измените состав или направление.",
    TOO_LARGE: "Заявка превышает вместимость целого рейса. Уменьшите количество.",
  };
  return { ...answer, detail: reason + (quote.reason ? nextStep[quote.reason] : "Доступную дату пока не удалось определить.") };
}

const alternative = {
  fare: "Для всей заявки берём больший тарифный расчёт: по весу или по объёму.",
  flight: "Если на ближайшем рейсе не хватает места по весу или по объёму, сервис проверяет следующие рейсы. Заявку не делят.",
  cargo: "Укажите название, вес одной упаковки и количество. Фото по желанию. Оценку объёма нужно сверить при приёмке.",
} as const;

export type ModelInput = {
  question: string;
  variants: readonly string[];
  calculation?: { byWeightKop: number; byVolumeKop: number; shippingKop: number }
    | { missingWeightG: number; missingVolumeCm3: number };
};

export function modelInput(topic: Topic, quote?: Preview): ModelInput {
  const variants: string[] = [topics[topic].text, alternative[topic]];
  let calculation: ModelInput["calculation"];
  if (quote && topic === "fare") {
    const { byWeightKop, byVolumeKop, shippingKop } = quote.totals;
    calculation = { byWeightKop, byVolumeKop, shippingKop };
    if (byWeightKop > byVolumeKop) variants.push("По весу сумма больше, поэтому её взяли за доставку.");
    if (byVolumeKop > byWeightKop) variants.push("По объёму сумма больше, поэтому её взяли за доставку.");
    if (byVolumeKop === byWeightKop) variants.push("Обе суммы совпали. В стоимость доставки эта сумма входит один раз.");
  }
  if (quote && topic === "flight") {
    const missing = shortage(quote);
    if (missing) calculation = { missingWeightG: missing.weightG, missingVolumeCm3: missing.volumeCm3 };
  }
  return { question: topics[topic].question, variants, calculation };
}

export function validatedPhrase(value: unknown, { variants }: ModelInput): string | undefined {
  if (typeof value !== "string" || value.length > MAX_REPLY_LENGTH) return;
  const phrase = value.trim().replace(/\s+/gu, " ");
  // На экран идут только известные русские формулировки. Даты, цифры и переходы добавляет приложение.
  return variants.find(approved => approved === phrase);
}

const MAX_REPLY_LENGTH = 360;
