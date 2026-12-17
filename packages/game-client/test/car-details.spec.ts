import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { RIM_STYLES } from "@avoria/game-config";
import { driveInput } from "../src/hanoi/drive-input";

it("mỗi kiểu mâm, má phanh và đầu ống xả có đúng một primitive trong GLB chung", () => {
  const glb = readFileSync(
    new URL(
      "../../../apps/web/public/models/vehicles/rims.glb",
      import.meta.url,
    ),
  );
  const { meshes } = JSON.parse(
    glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)),
  );
  const names = RIM_STYLES.slice(1).map((_, i) => "rim" + (i + 1));
  expect(meshes).toHaveLength(names.length + 2);
  for (const name of [...names, "caliper", "exhaust"]) {
    expect(
      meshes.find((mesh: { name: string }) => mesh.name === name)?.primitives,
    ).toHaveLength(1);
  }
});

it("nhả ga khi xe còn chạy phân biệt được với giữ ga bàn phím và cảm ứng", () => {
  const input = (keys: string[], throttle = 0) =>
    driveInput(new Set(keys), 15, 0, 0, 17, true, 0.02, { throttle, turn: 0 });
  expect(input(["KeyW"]).throttle).toBe(1);
  expect(input([], 0.8).throttle).toBe(0.8);
  expect(input([]).throttle).toBe(0);
  expect(input([]).velocity).toBeGreaterThan(14);
});
