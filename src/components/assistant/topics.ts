import type { Cart } from "@/lib/contracts";

export const MAX_QUESTION_LENGTH = 500;

export const topics = {
  fare: {
    question: "Как посчитали доставку?",
    text: "Сравниваем стоимость всей доставки по весу и по объёму. К цене товаров прибавляем большую из двух сумм.",
  },
  flight: {
    question: "Почему выбрали следующий рейс?",
    text: "Заявка едет целиком ближайшим рейсом, на котором хватает места и по весу, и по объёму.",
  },
  cargo: {
    question: "Как добавить свою коробку?",
    text: "Выберите «Добавить свой груз» и укажите количество, вес и объём одной упаковки. Отправить свой груз можно и без товаров.",
  },
} as const;

export type Topic = keyof typeof topics;
export type AssistantAnswer = {
  source: "local" | "ai";
  text: string;
  target?: Topic;
  detail?: string;
};

export function localHelp(topic?: Topic): AssistantAnswer {
  return topic
    ? { source: "local", text: topics[topic].text, target: topic }
    : { source: "local", text: "Выберите готовый вопрос о доставке, рейсах или своём грузе." };
}

// Помощнику не нужны название груза и форма с контактами, даже на запросе к нашему серверу.
export function assistantCart({ directionId, items }: Cart) {
  if (!items.length) return undefined;
  return {
    directionId,
    items: items.map(item => item.kind === "custom"
      ? { kind: item.kind, quantity: item.quantity, weightKg: item.weightKg, volumeM3: item.volumeM3 }
      : { kind: item.kind, quantity: item.quantity, productId: item.productId }),
  };
}
