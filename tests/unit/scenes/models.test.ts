import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("две компактные модели с геометрией и локальное превью", () => {
  for (const name of ["truck", "boxes"]) {
    const file = readFileSync(`public/models/${name}.glb`);
    expect(file.byteLength).toBeLessThan(500_000);
    expect(file.toString("ascii", 0, 4)).toBe("glTF");
    const data = JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12)));
    expect(data.meshes.length).toBeGreaterThan(0);
    expect(data.buffers[0].uri).toBeUndefined();
  }
  expect(readFileSync("public/models/loading-12.webp").toString("ascii", 8, 12)).toBe("WEBP");
});
