import { expect, it } from "vitest";
import { toHanoiWorld } from "@avoria/game-config";
import { planDistrictTrees } from "../src/hanoi/street-trees-plan";
import { bodyHitsStreetTree, vehicleHitsStreetTree } from "../src/hanoi/street-tree-trunks";

it("xe và người không đi xuyên gốc cây ven phố", () => {
  const tree = planDistrictTrees()[0]!;
  const at = toHanoiWorld({ x: tree.x, y: tree.z });
  expect(vehicleHitsStreetTree({ ...at, yaw: 0 }, "sport")).toBe(true);
  expect(vehicleHitsStreetTree({ x: at.x, y: at.y + 1.5, yaw: 0 }, "sport")).toBe(true); // đầu xe chạm gốc
  expect(vehicleHitsStreetTree({ x: at.x + 3, y: at.y, yaw: 0 }, "sport")).toBe(false);
  expect(bodyHitsStreetTree(at.x + 0.4, at.y, 0.3)).toBe(true);
  expect(bodyHitsStreetTree(at.x + 1, at.y, 0.3)).toBe(false);
});
