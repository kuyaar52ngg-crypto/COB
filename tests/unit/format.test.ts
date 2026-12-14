import { expect, test } from "vitest";
import { departureAt, formatMoney, formatUnit, formatVolume, formatWeight, weekStart, yakutskDate } from "@/lib/format";

test("полночь понедельника в Якутске меняет неделю и год независимо от зоны сервера", () => {
  const before = yakutskDate("2023-12-31T14:59:59.999Z");
  const after = yakutskDate("2023-12-31T15:00:00.000Z");
  expect([before, after]).toEqual(["2023-12-31", "2024-01-01"]);
  expect([weekStart(before), weekStart(after), weekStart("2026-01-04")])
    .toEqual(["2023-12-25", "2024-01-01", "2025-12-29"]);
  expect(departureAt(after, "00:00").toISOString()).toBe("2023-12-31T15:00:00.000Z");
  expect(() => departureAt("2026-02-29", "18:00")).toThrow();
  expect(() => departureAt("2026-02-28", "24:00")).toThrow();
});

test("суммы и измерения сохраняют значимые разряды, упаковки склоняются", () => {
  expect(formatMoney(180000).replaceAll(/\s/g, "")).toBe("1800₽");
  expect(formatMoney(199).replaceAll(/\s/g, "")).toBe("1,99₽");
  expect(formatWeight(750).replaceAll(/\s/g, "")).toBe("0,75кг");
  expect(formatVolume(1).replaceAll(/\s/g, "")).toBe("0,000001м³");
  expect(formatUnit(24, "бутылка")).toBe("24 бутылки");
  expect(formatUnit(40, "яйцо")).toBe("40 яиц");
  expect(formatUnit(11, "десяток")).toBe("11 десятков");
  expect(formatUnit(21, "ящик")).toBe("21 ящик");
});
