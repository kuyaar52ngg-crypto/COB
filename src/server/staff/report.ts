import "server-only";
import { and, count, eq, sql } from "drizzle-orm";
import { directions, flights, getDb, orders } from "@/db";
import type { Status } from "@/lib/contracts";
import {
  CAPACITY_CM3, CAPACITY_G, formatDateTime, formatMoney, formatVolume, formatWeight, normalizeName,
} from "@/lib/format";
import { readOptions } from "@/server/orders/catalog";
import type { Topic } from "./tip";

type Report = {
  facts: string[];
  advice: string;
  draft?: string;
};

const statuses = {
  confirmed: "Подтверждена",
  in_transit: "В пути",
  delivered: "Доставлена",
  cancelled: "Отменена",
} satisfies Record<Status, string>;

async function oneOrder(number: string): Promise<Report> {
  const [row] = await getDb().select({
    status: orders.status, destination: directions.name, departure: flights.departureAt,
    shipping: orders.shippingKop, total: orders.totalKop,
    departed: sql<boolean>`${flights.departureAt} <= statement_timestamp()`,
  }).from(orders).innerJoin(flights, eq(flights.id, orders.flightId))
    .innerJoin(directions, eq(directions.id, flights.directionId))
    .where(eq(orders.number, number)).limit(1);
  if (!row) return { facts: [], advice: "Заявка не найдена. Сверьте номер с квитанцией и повторите запрос." };
  const when = formatDateTime(row.departure) + " по Якутску";
  const notes = {
    confirmed: row.departed ? "Время по расписанию прошло. Проверьте у водителя, выехала ли машина."
      : "Перед отправкой проверьте фактический вес и габариты груза.",
    in_transit: "Перед обновлением статуса дождитесь подтверждения о получении груза.",
    delivered: "Проверьте историю статусов в карточке заявки, если клиент уточняет время доставки.",
    cancelled: "Отменённую заявку не восстановить. Если перевозка ещё нужна, предложите новый расчёт.",
  };
  const drafts = {
    confirmed: row.departed ? "Ваша заявка подтверждена. Фактическое отправление ещё нужно уточнить."
      : "Ваша заявка подтверждена. Плановая отправка: " + when + ".",
    in_transit: "Ваш груз в пути. За статусом можно следить по ссылке из квитанции.",
    delivered: "В системе груз отмечен как доставленный. Если вы его не получили, пожалуйста, сообщите нам.",
    cancelled: "Заявка отменена. Если доставка ещё нужна, можно оформить новую заявку.",
  };
  return {
    facts: [
      "№ " + number + " · " + statuses[row.status],
      row.destination + " · Рейс по расписанию: " + when,
      "Доставка " + formatMoney(row.shipping) + " · Всего " + formatMoney(row.total),
    ],
    advice: notes[row.status], draft: "Здравствуйте! " + drafts[row.status],
  };
}

async function overview(): Promise<Report> {
  const rows = await getDb().select({ status: orders.status, total: count() }).from(orders).groupBy(orders.status);
  const total = (status: Status) => rows.find(row => row.status === status)?.total ?? 0;
  const summary = {
    confirmed: total("confirmed"), in_transit: total("in_transit"),
    delivered: total("delivered"), cancelled: total("cancelled"),
  };
  return {
    facts: [
      "Все заявки · " + rows.reduce((sum, row) => sum + row.total, 0),
      "Подтверждено: " + summary.confirmed + " · В пути: " + summary.in_transit,
      "Доставлено: " + summary.delivered + " · Отменено: " + summary.cancelled,
    ],
    advice: summary.confirmed ? "Начните с подтверждённых заявок. Сверьте загрузку ближайших рейсов."
      : summary.in_transit ? "Уточните, какие грузы из тех, что в пути, уже получили."
      : "Сейчас нет заявок со статусом «Подтверждена» или «В пути».",
  };
}

function findRoute(rows: { name: string; id: string }[], turns: string[]) {
  const sorted = rows.sort((a, b) => b.name.length - a.name.length);
  for (const turn of turns.toReversed()) {
    const text = " " + normalizeName(turn).replace(/[^\p{L}\p{N}-]+/gu, " ") + " ";
    if (/ (?:все|всем|всех|везде) /u.test(text)) return;
    const match = sorted.find(row => text.includes(" " + normalizeName(row.name) + " "));
    if (match) return match;
  }
}

async function schedule(turns: string[], load: boolean): Promise<Report> {
  const { route, rows } = await getDb().transaction(async tx => {
    const destinations = await tx.select({ name: directions.name, id: directions.id }).from(directions);
    const route = findRoute(destinations, turns);
    // Минимальная доля свободного места по двум независимым лимитам.
    const free = sql`least(${flights.remainingG}::numeric / ${CAPACITY_G}, ${flights.remainingCm3}::numeric / ${CAPACITY_CM3})`;
    const rows = await tx.select({
      destination: directions.name, departure: flights.departureAt,
      weight: flights.remainingG, volume: flights.remainingCm3,
    }).from(flights).innerJoin(directions, eq(flights.directionId, directions.id))
      .where(and(eq(flights.open, true), eq(directions.active, true),
        sql`${flights.departureAt} > statement_timestamp()`,
        route ? eq(directions.id, route.id) : undefined))
      .orderBy(...(load ? [free] : []), flights.departureAt, directions.name, flights.id).limit(3);
    return { route, rows };
  }, readOptions);
  const scope = route ? "Пункт: " + route.name : "Все направления";
  if (!rows.length) return {
    facts: [scope], advice: "Открытых будущих рейсов не найдено. Проверьте расписание и видимость направления.",
  };
  const tight = rows.some(row => row.weight * 10 <= CAPACITY_G || row.volume * 10 <= CAPACITY_CM3);
  return {
    facts: [
      scope + (load ? " · Сначала самые загруженные" : " · Ближайшие отправления"),
      ...rows.map(row => row.destination + " · " + formatDateTime(row.departure) + " по Якутску\n"
        + "Свободно: " + formatWeight(row.weight) + " и " + formatVolume(row.volume)),
    ],
    advice: tight ? "На одном из рейсов осталось не больше 10% места по весу или объёму. Перед подтверждением проверьте оба лимита."
      : "На показанных рейсах осталось больше 10% по обоим лимитам. Проверяйте, что заявка помещается целиком.",
  };
}

export function report(topic: Topic, turns: string[], orderNumber?: string): Report | Promise<Report> {
  switch (topic) {
    case "order": return oneOrder(orderNumber!);
    case "orders": return overview();
    case "flights":
    case "load": return schedule(turns, topic === "load");
    case "settings": return {
      facts: [], advice: "Откройте настройки AI. Выберите провайдера, получите список моделей и сохраните текстовую модель. Не вставляйте ключ в чат.",
    };
    case "fare": return {
      facts: [], advice: "Базовый тариф определяет большая из двух сумм: по весу и по объёму. Если настроена топливная часть, к тарифу добавляется доля расходов на топливо по маршруту. Точная сумма видна в расчёте заявки.",
    };
  }
}
