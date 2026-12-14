import { expect, test } from "vitest";
import { cartSchema, confirmSchema, contactSchema, customItemSchema, quantitySchema } from "@/lib/order";

const cargo = {
  kind: "custom", name: "Коробка", quantity: 2, weightKg: "0.001", volumeM3: "0.000005",
};

test("количество упаковок целое от 1 до 999 999", () => {
  for (const quantity of [0, -1, 0.5, "1", "", NaN, Infinity, 1_000_000]) {
    expect(quantitySchema.safeParse(quantity).success, String(quantity)).toBe(false);
  }
  expect(quantitySchema.parse(1)).toBe(1);
  expect(quantitySchema.parse(999_999)).toBe(999_999);
});

test("масса и объём упаковки задаются точно до грамма и кубического сантиметра", () => {
  for (const value of [
    "", " ", "-1", "0", "0,00", "+0.1", "1e3", "1 000", "0,1.2", "Infinity",
    1, "9".repeat(1_000),
  ]) {
    expect(customItemSchema.safeParse({ ...cargo, weightKg: value }).success).toBe(false);
    expect(customItemSchema.safeParse({ ...cargo, volumeM3: value }).success).toBe(false);
  }
  const excessive = customItemSchema.safeParse({ ...cargo, weightKg: "1,0000", volumeM3: "0.0040010" });
  expect(excessive.error?.issues).toMatchObject([
    { path: ["weightKg"], message: expect.stringMatching(/3 знака/) },
    { path: ["volumeM3"], message: expect.stringMatching(/6 знаков/) },
  ]);
  expect(customItemSchema.parse({ ...cargo, weightKg: " 00,001 ", volumeM3: "0,000005" })).toEqual(cargo);
});

test("нужны направление, от 1 до 100 строк и непустые названия без управляющих символов", () => {
  const cart = { directionId: "d", items: Array(100).fill(cargo) };
  expect(cartSchema.safeParse(cart).success).toBe(true);
  for (const invalid of [
    { ...cart, items: [] }, { ...cart, items: [...cart.items, cargo] }, { ...cart, directionId: "" },
    { ...cart, items: [{ kind: "product", productId: " ", quantity: 1 }] },
  ]) expect(cartSchema.safeParse(invalid).success).toBe(false);
  for (const name of ["", " ", "\n", "A\0Б", "Один\nДва", "а".repeat(121)]) {
    expect(customItemSchema.safeParse({ ...cargo, name }).success).toBe(false);
  }
});

test("имя и ровно один подходящий контакт нормализуются для повторной отправки", () => {
  for (const [contactKind, contact, normalized] of [
    ["phone", "8 (999) 000-00-00", "+79990000000"],
    ["phone", "+7 999 000 00 00", "+79990000000"],
    ["phone", "+1 202 555 0100", "+12025550100"],
    ["telegram", "@User_1", "@user_1"],
    ["email", " test@EXAMPLE.invalid ", "test@example.invalid"],
  ]) {
    expect(contactSchema.parse({ name: " Имя ", contactKind, contact })).toEqual({
      name: "Имя", contactKind, contact: normalized,
    });
    expect(contactSchema.safeParse({ name: "  ", contactKind, contact }).success).toBe(false);
  }
  for (const [contactKind, contact] of [
    ["phone", " "], ["phone", "+7 900"], ["phone", "9990000000"], ["phone", "ххх+79990000000"],
    ["telegram", "username"], ["telegram", "@user"], ["telegram", "@имяимя"],
    ["email", "xxx@"], ["email", "abc"], ["other", "@somebody"],
  ]) {
    expect(contactSchema.safeParse({ name: "Имя", contactKind, contact }).success).toBe(false);
  }
});

test("подтверждение требует ключ UUID и подписанное предложение", () => {
  const invalid = confirmSchema.safeParse({
    directionId: "d", items: [cargo], name: "Имя", contact: "@example", contactKind: "telegram",
    key: "guessable", offer: " ",
  });
  expect(invalid.error?.issues.map(issue => issue.path)).toEqual([["key"], ["offer"]]);
});
