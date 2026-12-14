export const CAPACITY_G = 4_000_000;
export const CAPACITY_CM3 = 16_000_000;
export const YAKUTSK = "Asia/Yakutsk";

const calendar = new Intl.DateTimeFormat("sv-SE", { timeZone: YAKUTSK });
const clock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: YAKUTSK, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const dateTime = new Intl.DateTimeFormat("ru-RU", {
  timeZone: YAKUTSK, day: "numeric", month: "long", year: "numeric",
  hour: "2-digit", minute: "2-digit",
});

export function yakutskDate(instant: Date | string) {
  return calendar.format(new Date(instant));
}

export function formatDateTime(instant: Date | string) {
  return dateTime.format(new Date(instant));
}

function parseDay(date: string) {
  const day = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(day.getTime())
    || day.toISOString().slice(0, 10) !== date) {
    throw new RangeError("Укажите существующую дату.");
  }
  return day;
}

export function addDays(date: string, days: number) {
  const day = parseDay(date);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

export function weekStart(date: string) {
  return addDays(date, -((parseDay(date).getUTCDay() + 6) % 7));
}

// Календарная дата и часы диспетчера всегда относятся к Якутску.
export function departureAt(date: string, time: string) {
  parseDay(date);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new RangeError("Укажите время в формате ЧЧ:ММ.");
  }
  const hint = new Date(`${date}T${time}:00Z`);
  const local = Date.parse(`${yakutskDate(hint)}T${clock.format(hint)}:00Z`);
  const result = new Date(hint.getTime() - (local - hint.getTime()));
  if (yakutskDate(result) !== date || clock.format(result) !== time) {
    throw new RangeError("Этого времени нет в календаре Якутска.");
  }
  return result;
}

const integer = new Intl.NumberFormat("ru-RU");

function scaled(value: number, places: number, symbol: string) {
  if (!Number.isSafeInteger(value)) throw new RangeError("Значение вне допустимого диапазона.");
  const digits = Math.abs(value).toString().padStart(places + 1, "0");
  const fraction = digits.slice(-places);
  const tail = places === 2 && fraction !== "00" ? fraction : fraction.replace(/0+$/, "");
  const whole = integer.format(Number(digits.slice(0, -places)));
  return `${value < 0 ? "−" : ""}${whole}${tail ? "," + tail : ""}\u00a0${symbol}`;
}

export const formatMoney = (kop: number) => scaled(kop, 2, "₽");
export const formatWeight = (grams: number) => scaled(grams, 3, "кг");
export const formatVolume = (cm3: number) => scaled(cm3, 6, "м³");

const plurals = new Intl.PluralRules("ru-RU");
const units: Record<string, [string, string]> = {
  "ящик": ["ящика", "ящиков"],
  "десяток": ["десятка", "десятков"],
  "бутылка": ["бутылки", "бутылок"],
  "яйцо": ["яйца", "яиц"],
  "коробка": ["коробки", "коробок"],
  "упаковка": ["упаковки", "упаковок"],
  "пачка": ["пачки", "пачек"],
  "пакет": ["пакета", "пакетов"],
  "банка": ["банки", "банок"],
};

export function formatUnit(quantity: number, unit: string) {
  const rule = plurals.select(quantity);
  const word = rule === "one" ? unit : units[unit]?.[rule === "few" ? 0 : 1] ?? unit;
  return `${integer.format(quantity)} ${word}`;
}

export function normalizeName(value: string) {
  return value.trim().replace(/\s+/gu, " ").toLowerCase().replaceAll("ё", "е");
}
