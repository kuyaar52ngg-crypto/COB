import { randomUUID } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { containsSensitiveInput, flightEvidence, productEvidence } from "@/server/admin-agent/provenance";
import { draftTtlMs, issueDraft, readDraft } from "@/server/admin-agent/token";

afterEach(() => vi.unstubAllEnvs());

const routes = [
  { id: "tik", name: "Тикси", district: "Булунский" },
  { id: "cho", name: "Чокурдах", district: "Аллаиховский" },
];
const flight = { action: "createFlight", directionId: "tik", date: "2027-01-25", time: "09:30" } as const;
const product = {
  action: "createProduct", name: "Чай чёрный", price: "1200.50", weight: "2.25", volume: "0.015",
  unit: "коробка", inside: "10", insideUnit: "пачка", available: true,
} as const;

test("дата, время и активный пункт должны однозначно присутствовать в запросе", () => {
  const evidence = (text: string) => flightEvidence(text, flight, routes, "2027-01-24");
  expect(evidence("Новый рейс: Тикси, 25 января 2027 в 9:30 по Якутску.")).toEqual({
    directionId: "tik", date: "2027-01-25", time: "09:30",
  });
  expect(evidence("В Тикси завтра в 09:30.").date).toBe("2027-01-25");
  expect(evidence("Рейс в Тикси 25.01.2027 в 09:30.").date).toBe("2027-01-25");
  expect(evidence("В Тикси 09:30.").date).toBeUndefined();
  expect(evidence("Тикси 2027-01-25.").time).toBeUndefined();
  expect(evidence("Тикси или Чокурдах, завтра в 09:30.").directionId).toBeUndefined();
  expect(evidence("В неизвестный пункт 25.01.2027 09:30.").directionId).toBeUndefined();
  expect(evidence("Тикси 2027-01-25 в 09:30 или 11:40.").time).toBeUndefined();
  expect(evidence("Тикси завтра 9:30 МСК.").time).toBeUndefined();
});

test("отдельная доказуемость суммы, массы, объёма и числа вложений; витрина по явной просьбе", () => {
  const evidence = (text: string) => productEvidence(text, product);
  const description = "Чай чёрный. Коробка, внутри 10 пачек. Цена 1 200,50 ₽, масса 2,25 кг, объём 0,015 м³.";
  expect(evidence(description)).toMatchObject({
    name: "Чай чёрный", price: "1200.5", weight: "2.25", volume: "0.015",
    unit: "коробка", inside: "10", insideUnit: "пачка", available: false,
  });
  expect(evidence(description + " Покажи на витрине.").available).toBe(true);
  expect(evidence(description + " Не показывать на витрине.").available).toBe(false);
  expect(evidence(description.replace("₽", "кг")).price).toBeUndefined();
  expect(evidence(description.replace("₽", "₽/кг")).price).toBeUndefined();
  expect(evidence(description.replace("₽", "₽ за 1 кг")).price).toBeUndefined();
  expect(evidence(description + " Или 1300 ₽.").price).toBeUndefined();
  expect(evidence(description.replace("10 пачек", "1 пачка")).inside).toBeUndefined();
  expect(evidence(description.replace("2,25 кг", "- 2,25 кг")).weight).toBeUndefined();
  expect(evidence(description.replace("Коробка", "10 коробок")).unit).toBeUndefined();
  expect(evidence(description.replace("объём 0,015 м³", "")).volume).toBeUndefined();
  expect(evidence("Чай чёрный; 1200.5 кг, 2.25 м³, 0.015 ₽.").weight).toBeUndefined();
});

test("распознаёт распространённые ключи и контакты, но не даты и характеристики упаковок", () => {
  expect(containsSensitiveInput("Почта staff@example.invalid")).toBe(true);
  expect(containsSensitiveInput("ключ: тест")).toBe(true);
  expect(containsSensitiveInput("телефон +7 (900) 000-20-32")).toBe(true);
  expect(containsSensitiveInput("Bearer dummy")).toBe(true);
  expect(containsSensitiveInput("25.01.2027; 09:30; 1 200,50 ₽; 6 пачек")).toBe(false);
});

test("подпись привязана к администратору, содержимому и сроку", () => {
  vi.stubEnv("AUTH_SECRET", randomUUID());
  const now = Date.now();
  const draft = {
    action: "createFlight", exp: now + draftTtlMs, id: randomUUID(),
    fields: { directionId: "tik", date: "2027-01-25", time: "09:30" },
    label: { name: "Тикси", district: "Булунский" },
  } as const;
  const token = issueDraft("admin-a", draft);
  expect(readDraft("admin-a", token, now)).toEqual(draft);
  expect(readDraft("admin-b", token, now)).toBeNull();
  expect(readDraft("admin-a", token, now + draftTtlMs)).toBeNull();
  const [body, mac] = token.split(".");
  const changed = Buffer.from(JSON.stringify({ ...draft, fields: { ...draft.fields, time: "10:30" } })).toString("base64url");
  expect(readDraft("admin-a", changed + "." + mac, now)).toBeNull();
  expect(readDraft("admin-a", body + "." + "0".repeat(64), now)).toBeNull();
});
