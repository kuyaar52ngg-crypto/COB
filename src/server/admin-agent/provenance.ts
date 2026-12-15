import "server-only";
import { normalizeName, addDays } from "@/lib/format";
import type { AdminAgentFlightFields, AdminAgentProductFields, ProductUnit } from "@/lib/admin-agent";
import type { Proposal } from "./schema";

export type AgentDirection = { id: string; name: string; district: string };

const aliases: Record<ProductUnit, string> = {
  "ящик": "ящик(?:а|ов|е)?",
  "десяток": "десятк(?:а|ов|е)|десяток",
  "коробка": "коробк(?:а|и|у|е)|коробок",
  "упаковка": "упаковк(?:а|и|у|е)|упаковок",
  "пачка": "пачк(?:а|и|у|е)|пачек",
  "пакет": "пакет(?:а|ов|е)?",
  "банка": "банк(?:а|и|у|е)|банок",
  "бутылка": "бутылк(?:а|и|у|е)|бутылок",
  "яйцо": "яйц(?:о|а|е)|яиц",
};
const months = [
  "января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа",
  "сентября", "октября", "ноября", "декабря",
];
const escape = (value: string) => value.replace(/[.*+?^{}()[\]\\|]/g, "\\$&");
const before = "(?<![\\p{L}\\p{N}_])";
const after = "(?![\\p{L}\\p{N}_])";
const contains = (text: string, pattern: string) => new RegExp(before + "(?:" + pattern + ")" + after, "u").test(text);

export function containsSensitiveInput(text: string) {
  // Не пытаться вычищать контакты и ключи и отправлять остальное: просьбу можно быстро переписать.
  return /(?:https?:\/\/|postgres(?:ql)?:\/\/|api[_ -]?key|access[_ -]?token|bearer\s+|sk-[\w-]{12,}|gh[pousr]_[\w-]{12,}|ключ\s*[:=]|пароль\s*[:=])/iu.test(text)
    || /[\p{L}\d_.%+-]+@[\p{L}\d.-]+\.[\p{L}]{2,}|(?<!\w)@[a-z\d_]{4,}/iu.test(text)
    || /(?<!\d)\+\d(?:\s*[\d()\-]){9,}|(?<!\d)[78](?:\s*[\d()\-]){10}(?!\d)/u.test(text);
}

function one<T>(values: T[]) {
  const uniq = [...new Set(values)];
  return uniq.length === 1 ? uniq[0] : undefined;
}

function dates(text: string, today: string) {
  const found: string[] = [];
  const iso = (year: string, month: string, day: string) => year + "-" + month.padStart(2, "0") + "-" + day.padStart(2, "0");
  for (const match of text.matchAll(/(?<![\d.])(\d{4})-(\d\d)-(\d\d)(?!\d)/g)) found.push(iso(match[1], match[2], match[3]));
  for (const match of text.matchAll(/(?<![\d.])(\d{1,2})\.(\d{1,2})\.(\d{4})(?!\d)/g)) found.push(iso(match[3], match[2], match[1]));
  const russian = new RegExp("(?<!\\d)(\\d{1,2}) (" + months.join("|") + ") (\\d{4})(?!\\d)", "gu");
  for (const match of text.matchAll(russian)) found.push(iso(match[3], String(months.indexOf(match[2]) + 1), match[1]));
  ["сегодня", "завтра", "послезавтра"].forEach((word, days) => {
    if (contains(text, word)) found.push(addDays(today, days));
  });
  return one(found);
}

function times(text: string) {
  if (contains(text, "мск|москва|москве|utc|gmt|часовому поясу")) return undefined;
  return one([...text.matchAll(/(?<![\p{L}\d])([01]?\d|2[0-3]):([0-5]\d)(?!\d)/gu)]
    .map(match => match[1].padStart(2, "0") + ":" + match[2]));
}

export function mentionedDirections(text: string, directions: readonly AgentDirection[]) {
  const source = normalizeName(text.normalize("NFKC"));
  return directions.filter(direction => [direction.name, direction.id].some(value =>
    contains(source, escape(normalizeName(value.normalize("NFKC"))))));
}

export function flightEvidence(
  text: string, predicted: Extract<Proposal, { action: "createFlight" }>, directions: readonly AgentDirection[], today: string,
): Partial<AdminAgentFlightFields> {
  const source = normalizeName(text.normalize("NFKC"));
  const [direction, ambiguous] = mentionedDirections(text, directions);
  const date = dates(source, today);
  const time = times(source);
  return {
    directionId: !ambiguous && direction?.id === predicted.directionId ? direction?.id : undefined,
    date: date && date === predicted.date ? date : undefined,
    time: time && time === predicted.time ? time : undefined,
  };
}

const number = "(?:\\d{1,3}(?: \\d{3})+|\\d+)(?:[.,]\\d+)?";
const notAfterNumber = "(?<![\\d.,+−-])";
function canonicalNumber(raw: string) {
  const value = raw.replace(/ /g, "").replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(value)) return undefined;
  const [whole, fraction = ""] = value.split(".");
  const front = whole.replace(/^0+(?=\d)/, "");
  const tail = fraction.replace(/0+$/, "");
  return tail ? front + "." + tail : front;
}

function measure(text: string, unit: string, predicted: string | null | undefined, wholePackage = false) {
  if (!predicted) return undefined;
  const noPerUnit = wholePackage ? "(?!\\s*(?:/|за (?:1 )?(?:кг|шт|пачку|единицу)))" : "";
  const matches = [...text.matchAll(new RegExp(notAfterNumber + "(" + number + ")\\s*(?:" + unit + ")" + after + noPerUnit, "gu"))];
  const evidence = one(matches
    .filter(match => !/[-−+]\s*$/u.test(text.slice(0, match.index)))
    .map(match => canonicalNumber(match[1])));
  return evidence && evidence === canonicalNumber(predicted) ? evidence : undefined;
}

function salesUnitMention(text: string, unit: ProductUnit) {
  const matches = text.matchAll(new RegExp(before + "(?:" + aliases[unit] + ")" + after, "gu"));
  return [...matches].some(match => !/\d\s*$/u.test(text.slice(0, match.index)));
}

export function productEvidence(text: string, predicted: Extract<Proposal, { action: "createProduct" }>): Partial<AdminAgentProductFields> {
  const source = normalizeName(text.normalize("NFKC"));
  const { name, unit, insideUnit } = predicted;
  return {
    name: name && contains(source, escape(normalizeName(name.normalize("NFKC")))) ? name : undefined,
    price: measure(source, "₽|руб(?:лей|ля|ль)?|rub", predicted.price, true),
    weight: measure(source, "кг|килограмм(?:а|ов)?|kg", predicted.weight, true),
    volume: measure(source, "м\\s*3|m\\s*3|куб(?:[.]?\\s*м(?:етр(?:а|ов)?)?)?", predicted.volume, true),
    unit: unit && salesUnitMention(source, unit) ? unit : undefined,
    inside: insideUnit ? measure(source, aliases[insideUnit], predicted.inside) : undefined,
    insideUnit: insideUnit && contains(source, aliases[insideUnit]) ? insideUnit : undefined,
    // По умолчанию скрываем. AI не может включить витрину без явной команды из запроса.
    available: predicted.available === true && contains(source, "покажи на витрине|показывать на витрине|опубликуй|опубликовать")
      && !contains(source, "не|скрыть|скрой|скрытый"),
  };
}
