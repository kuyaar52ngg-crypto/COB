import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { prepareCloudAccess } from "../../../scripts/prepare-cloud-access.mjs";

let root: string;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), "cob-cloud-access-")); });
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

test("creates separate dispatcher credentials without storing a session secret", () => {
  const directory = join(root, "private");
  const file = prepareCloudAccess(directory);
  expect(lstatSync(directory).mode & 0o777).toBe(0o700);
  expect(lstatSync(file).mode & 0o777).toBe(0o600);
  const original = readFileSync(file, "utf8");
  expect(JSON.parse(original)).toEqual({
    DISPATCHER_LOGIN: expect.stringMatching(/^dispatcher-[a-f0-9]{12}$/),
    DISPATCHER_PASSWORD: expect.stringMatching(/^[a-f0-9]{48}$/),
  });
  expect(() => prepareCloudAccess(directory)).toThrow(/EEXIST/);
  expect(readFileSync(file, "utf8")).toBe(original);
});

test("rejects directory and file symlinks without modifying the target", () => {
  const directory = join(root, "private");
  const target = join(root, "target");
  mkdirSync(directory, { mode: 0o700 });
  writeFileSync(target, "unchanged");
  symlinkSync(directory, join(root, "aliased"));
  expect(() => prepareCloudAccess(join(root, "aliased"))).toThrow(/0700/);
  symlinkSync(target, join(directory, "cloud-dispatcher.json"));
  expect(() => prepareCloudAccess(directory)).toThrow(/EEXIST/);
  expect(readFileSync(target, "utf8")).toBe("unchanged");
});
