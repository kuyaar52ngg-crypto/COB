import "server-only";
import { normalizeName } from "@/lib/format";

import type { Tone, Topic } from "./tip";
type Intent = {
  topic?: Topic;
  orderNumber?: string;
  draft: boolean;
  tone: Tone;
  stop?: "action" | "private";
};

// За границу сервиса не уйдёт ни вопрос, ни ответ предыдущего хода.
// Из продолжения беседы извлекаем только задачу и пожелания к форме ответа.
export function interpret(input: string[], admin: boolean): Intent {
  let intent: Intent = { draft: false, tone: "neutral" };
  for (const raw of input) {
    const q = normalizeName(raw);
    const matches = (stems: RegExp) => q.split(/[^\p{L}]+/u).some(word => stems.test(word));
    const number = q.match(/(?:^|[^а-яa-z0-9])((?:ср-[a-f0-9]{16}|уч-[a-f0-9]{8}))(?![a-z0-9])/iu)?.[1]?.toUpperCase();
    const draft = matches(/^(чернов|текст|сформулир|сообщени|напиши|составь|ответь|ответ$|ответить)/);
    const short = matches(/^(сократ|покороч|короч|крат|кратк|коротк|сжат)/);
    const warm = matches(/^(теплее|дружелюб|вежлив|мягче|помягче|проще)/);
    const tone = short ? "short" : warm ? "warm" : "neutral";
    if (matches(/^(контакт|телефон|парол|логин|токен|секрет|почту|фио|трек|ссылк)/)) {
      intent = { stop: "private", draft: false, tone };
      continue;
    }
    if (matches(/^(отмени$|отмените$|забронируй|отправь|пошли$|перенеси|удали|смени$|сохрани$|создай|поменяй|назначь|обнови$|измени$|закрой$|отметь|напомни)/)) {
      intent = { stop: "action", draft: false, tone };
      continue;
    }
    const topic = number ? "order"
      : matches(/^(модел|провайдер|настройк|ии$|ai$|openrouter|openai)/) ? "settings"
      : matches(/^(тариф|цен|стоимост|расчет|рассчит|топлив|бензин)/) ? "fare"
      : matches(/^(мест|загруз|заполн|занят|влез|вмест|остат|свобод|перегруз|дефицит|тесн|лимит)/) ? "load"
      : matches(/^(рейс|расписан|выезд|машин|отправк|отправлен|уедет)/) ? "flights"
      : matches(/^(сводк|статус|заявк|заказ|смен|доставлен|подтвержд|отмен|статистик|обзор)/) ? "orders"
      : undefined;
    const follow = !topic && (draft || warm || short || /^(а |и |что дальше|подробн|поясни|повтори|по не|по это)/u.test(q));
    const previous = follow || (topic === "orders" && !number && /(?:этой|этому|этого|ней|нему)/u.test(q));
    intent = {
      topic: previous && intent.topic ? intent.topic : topic,
      orderNumber: number ?? (previous ? intent.orderNumber : undefined),
      draft: draft || (follow && intent.draft),
      tone: tone !== "neutral" || !follow ? tone : intent.tone,
    };
  }
  if (intent.topic === "settings" && !admin) return { stop: "private", draft: false, tone: "neutral" };
  return intent;
}

export function safeReply(value: unknown) {
  if (typeof value !== "string") return;
  const text = value.trim();
  if (text.length < 5 || text.length > 720 || !/[а-я]/iu.test(text)
    || /[\d@<>{}\x60#*_\/\\[\]\p{Cf}]/u.test(text)
    || /(?:[\p{L}]\.[\p{L}]|https?:|гарантир|забронировал|отправил|отменил|удалил|изменил|обновил|ключ|парол|токен)/iu.test(text)) return;
  return text;
}
