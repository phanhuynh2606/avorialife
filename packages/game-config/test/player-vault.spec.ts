import { describe, expect, it } from "vitest";
import { createHanoiWalk } from "../src/hanoi-walk";
import { PLAYER_HEIGHT } from "../src/player-vault";

const from = { x: -0.8, y: 0 };
const forward = { x: 1, y: 0 };
const bounds = { west: -5, east: 5, north: -5, south: 5 };
const wall = (height?: number, width = 0.16, x = 0) => ({
  id: x,
  height,
  outline: [
    { x, y: -2 },
    { x: x + width, y: -2 },
    { x: x + width, y: 2 },
    { x, y: 2 },
    { x, y: -2 },
  ],
});

describe("vượt vật cản", () => {
  it("tìm được điểm đáp thoáng sau rào thấp, nhưng đường đi bộ vẫn bị chặn", () => {
    const map = createHanoiWalk([wall(PLAYER_HEIGHT - 0.01)], [], [], bounds);
    const plan = map.vault(from, forward)!;
    expect(plan.height).toBeLessThan(PLAYER_HEIGHT);
    expect(plan.support).toMatchObject({
      height: PLAYER_HEIGHT - 0.01,
      y: -0.3,
    });
    expect(plan.support?.x).toBeCloseTo(0.045);
    expect(plan.landing.x).toBeCloseTo(1.4);
    expect(map.walkable(plan.landing)).toBe(true);
    expect(map.clear(from, plan.landing)).toBe(false);
  });

  it("kiểm tra toàn bộ khoảng trống thêm sau rào, không đáp xuyên vật cản tiếp theo", () => {
    const map = createHanoiWalk([wall(1), wall(3, 0.1, 1.5)], [], [], bounds);
    expect(map.walkable({ x: 0.9, y: 0 })).toBe(true);
    expect(map.vault(from, forward)).toBeNull();
  });

  it("từ chối chiều cao bằng hoặc hơn nhân vật, chiều cao chưa biết, và mặt nước", () => {
    for (const height of [PLAYER_HEIGHT, PLAYER_HEIGHT + 0.01, undefined]) {
      expect(
        createHanoiWalk([wall(height)], [], [], bounds).vault(from, forward),
      ).toBeNull();
    }
    expect(
      createHanoiWalk([], [wall(0.3)], [], bounds).vault(from, forward),
    ).toBeNull();
  });

  it("chặn vật quá xa, quá rộng, chồng vật cản và chỗ đáp ngoài bản đồ", () => {
    for (const map of [
      createHanoiWalk([wall(1, 0.16, 1.5)], [], [], bounds),
      createHanoiWalk([wall(1, 1.8)], [], [], bounds),
      createHanoiWalk([wall(1), wall(3, 0.16, 0.1)], [], [], bounds),
      createHanoiWalk([wall(1)], [], [], { ...bounds, east: 0.9 }),
    ])
      expect(map.vault(from, forward)).toBeNull();
  });
});
