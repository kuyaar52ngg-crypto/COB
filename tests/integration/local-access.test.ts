import { mkdtempSync, rmSync, symlinkSync, statSync, unlinkSync } from "node:fs";
import { expect, test } from "vitest";
import { localAccess } from "../../scripts/local-access";

test("локальный вход сохраняется между запусками, символьные ссылки запрещены", () => {
  const directory = mkdtempSync(".local/tests/access-");
  const file = directory + "/dispatcher.json";
  try {
    const first = localAccess(directory);
    expect(statSync(directory).mode & 0o777).toBe(0o700);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(JSON.stringify(first) === JSON.stringify(localAccess(directory))).toBe(true);
    unlinkSync(file);
    symlinkSync("other", file);
    expect(() => localAccess(directory)).toThrow();
    unlinkSync(file);
    symlinkSync(".", file);
    expect(() => localAccess(file)).toThrow();
  } finally {
    rmSync(directory, { recursive: true });
  }
});
