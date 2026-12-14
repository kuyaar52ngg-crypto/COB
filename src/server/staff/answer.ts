import "server-only";
import { z } from "zod";
import { auth } from "@/auth";
import { isStaffRole } from "@/lib/roles";
import { HISTORY_LIMIT, QUESTION_LIMIT, type StaffReply } from "@/lib/staff-assistant";
import { sameOrigin } from "@/server/access";
import { BodyTooLarge, boundedText } from "@/server/assistant/body";
import { checkRateLimit } from "@/server/limits";
import { OrderError } from "@/server/orders/error";
import { interpret } from "./intent";
import { genericTip } from "./tip";
import { report } from "./report";

const line = z.string().max(QUESTION_LIMIT).trim().min(1);
const schema = z.strictObject({ question: line, history: z.array(line).max(HISTORY_LIMIT).default([]) });
const maxBytes = 12 * 1024;
const windowMs = 60_000;
const fallbackDraft = "Здравствуйте! Подскажите, пожалуйста, номер заявки из квитанции, чтобы мы проверили статус груза.";

async function input(request: Request) {
  if (!sameOrigin(request)) throw new OrderError(403, { code: "FORBIDDEN", message: "Откройте чат на сайте." });
  const user = (await auth())?.user;
  if (!user?.id) throw new OrderError(401, { code: "UNAUTHORIZED", message: "Войдите в кабинет заново." });
  if (!isStaffRole(user.role)) throw new OrderError(403, { code: "FORBIDDEN", message: "Чат доступен только сотрудникам." });
  if (!/^application\/json(?:;|$)/i.test(request.headers.get("content-type") ?? "")) {
    throw new OrderError(415, { code: "VALIDATION", message: "Ожидается JSON." });
  }
  if (!await checkRateLimit("staff:assistant", user.id, 12, windowMs)) {
    throw new OrderError(429, { code: "RATE_LIMIT", message: "Слишком много вопросов. Повторите через минуту." });
  }
  const tooLarge = new OrderError(413, { code: "VALIDATION", message: "Сократите сообщение." });
  if (Number(request.headers.get("content-length")) > maxBytes) throw tooLarge;
  let data: unknown;
  try {
    data = JSON.parse(await boundedText(request.body, maxBytes));
  } catch (error) {
    if (error instanceof BodyTooLarge) throw tooLarge;
    throw new OrderError(400, { code: "VALIDATION", message: "Не удалось прочитать сообщение." });
  }
  const { question, history } = schema.parse(data);
  return { admin: user.role === "admin", turns: [...history, question] };
}

export async function answer(request: Request): Promise<StaffReply> {
  const { admin, turns } = await input(request);
  const task = interpret(turns, admin);
  const local = { source: "local", link: "desk" } as const;
  if (task.stop === "action") return {
    ...local, text: "Я только читаю данные и готовлю черновики. Изменений и отправок не было. Действия доступны в кабинете.",
  };
  if (task.stop === "private") return {
    ...local, text: "Не показываю закрытые настройки, ключи и личные данные. Могу проверить статус по номеру заявки.",
  };
  if (!task.topic && !task.draft) return {
    ...local, text: "Могу проверить загрузку, ближайшие рейсы, статусы заявок и подготовить ответ клиенту. Для конкретной заявки укажите её номер из квитанции.",
  };
  if (task.draft && task.topic !== "order") {
    const text = await genericTip("orders", task.tone, true, request.signal);
    return { ...local, draft: true, source: text ? "ai" : "local", text: text || fallbackDraft };
  }
  const topic = task.topic!;
  const link = topic === "settings" ? "ai" : topic === "fare" && admin ? "delivery" : "desk";
  const [summary, tip] = await Promise.all([
    report(topic, turns, task.orderNumber),
    topic === "orders" || topic === "load" || topic === "flights"
      ? genericTip(topic, task.tone, false, request.signal) : undefined,
  ]);
  const showDraft = task.draft && !!summary.draft;
  return {
    source: tip ? "ai" : "local", link, facts: summary.facts, draft: showDraft,
    text: showDraft ? summary.draft! : tip ? summary.advice + "\n\nСовет AI: " + tip : summary.advice,
  };
}
