import "server-only";
import { runAI } from "@/server/ai";
import { checkRateLimit } from "@/server/limits";
import { safeReply } from "./intent";

const tasks = {
  orders: "Как разобрать очередь заявок по статусам в начале смены?",
  flights: "Как подготовиться к рейсу? Подскажите один шаг проверки перед отправкой.",
  load: "Объясните, почему у машины может остаться место по весу, но кончиться по объёму.",
  order: "Как безопасно ответить клиенту, который уточняет статус заявки?",
  fare: "Объясните расчёт стоимости доставки.",
  settings: "Как проверить настройки модели помощника?",
} as const;

export type Topic = keyof typeof tasks;
export type Tone = "neutral" | "short" | "warm";

// Изолированная библиотека подсказок: наружу могут уйти только статические
// строки ниже. Модуль не принимает вопрос, историю, номер или данные из БД.
export async function genericTip(topic: Topic, tone: Tone, draft: boolean, signal: AbortSignal) {
  const style = tone === "short" ? "Одно короткое предложение." : tone === "warm"
    ? "Просто и доброжелательно, не больше трёх предложений." : "Не больше двух предложений.";
  const request = draft ? "Напишите вежливую просьбу уточнить номер заявки из квитанции для проверки статуса. Только текст для клиента."
    : tasks[topic];
  try {
    if (signal.aborted || !await checkRateLimit("staff:assistant:ai", "shared", 40, 60_000)) return;
    return safeReply(await runAI({
      purpose: "staff", signal,
      messages: [
        { role: "system", content: [
          "Помощник службы доставки. Сформулируйте общий совет по-русски, обычным текстом.", style,
          "Вы не видите реальных данных и не можете выполнять действия. Не делайте заявлений о конкретных заказах.",
          "Без цифр, дат, имён, мест, ссылок, кода, гарантий или обещаний. Не просите контактных данных.",
        ].join(" ") },
        { role: "user", content: request },
      ],
    }));
  } catch {
    // Без настроенной модели или при сбое сохраняем локальные подсказки.
    return;
  }
}
