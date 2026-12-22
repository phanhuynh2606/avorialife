import { describe, expect, it } from "vitest";
import { FARM, houseFootprint, houseSize } from "../src/farm";
import { farmPropFeet } from "../src/farm-props";
import { barnFeet, solidFences, walkable } from "../src/player-walk";

const STEP = 0.2;

/** Loang từ chỗ xuất hiện: mọi điểm người chơi đi bộ tới được (không nhảy qua vật cản). */
function reachable(houseLevel: number, unlocked: number) {
  const rects = [...houseFootprint(houseLevel), ...farmPropFeet(houseLevel), ...barnFeet({ CHICKEN: 3, COW: 3, PIG: 3 })];
  const fences = solidFences(houseLevel);
  const start: [number, number] = [Math.round(FARM.spawn[0] / STEP), Math.round(FARM.spawn[2] / STEP)];
  const seen = new Set([start.join()]);
  const queue = [start];
  for (let next = queue.pop(); next; next = queue.pop())
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const cell: [number, number] = [next[0] + dx, next[1] + dz];
      if (seen.has(cell.join()) || !walkable(cell[0] * STEP, cell[1] * STEP, rects, fences, false, houseLevel, unlocked)) continue;
      seen.add(cell.join());
      queue.push(cell);
    }
  return [...seen].map((key) => key.split(",").map((n) => Number(n) * STEP) as [number, number]);
}

describe("đi bộ quanh vườn", () => {
  it.each([[1, 6], [2, 24], [3, 48]])("nhà cấp %i, %i ô ruộng: tới được mọi chỗ cần dùng", (houseLevel, unlocked) => {
    const cells = reachable(houseLevel, unlocked);
    const { D, porch } = houseSize(houseLevel);
    const [hx, , hz] = FARM.house;
    const spots: Record<string, [number, number, number]> = {
      "bậc thềm": [hx, hz + D / 2 + porch + 0.9, 0.5],
      "giếng": [FARM.well[0], FARM.well[2], 1.6],
      "bếp": [FARM.stove[0], FARM.stove[2] + 0.9, 0.5],
      "rương": [FARM.chest[0], FARM.chest[2] + 0.9, 0.5],
      "bảng nhật ký": [FARM.logBoard[0], FARM.logBoard[2] + 0.7, 0.5],
      "cửa nhà tắm": [FARM.bath[0], FARM.bath[2] + 0.9, 0.7],
      "gốc khế": [FARM.tree[0], FARM.tree[2], 1.3],
      ...Object.fromEntries(FARM.plots.slice(0, unlocked).map(([x, z], i) => [`ô ruộng ${i}`, [x, z, 0.9]])),
    };
    const missing = Object.entries(spots)
      .filter(([, [x, z, r]]) => !cells.some(([cx, cz]) => Math.hypot(cx - x, cz - z) <= r))
      .map(([name]) => name);
    expect(missing).toEqual([]);
  });
});
