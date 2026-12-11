import { describe, expect, it } from "vitest";
import { createHanoiWalk } from "../src/hanoi-walk";
import { DRIVING_GROUND } from "../src/driving-exam";
import { COURT_PLANTERS, HANOI_GATES, courtPoint, createHanoiMapWalk, planHanoiMapStreets } from "../src/hanoi-layout";
import { HANOI_MAP } from "../src/hanoi-map";
import { findInteriorVault, interiorWalkable } from "../src/interiors";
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

  it("chặn bụi cây dải phân cách ngoài phố cho người đi bộ (không đi xuyên)", () => {
    const walk = createHanoiMapWalk(HANOI_MAP);
    const { medianHedges } = planHanoiMapStreets(HANOI_MAP);
    expect(medianHedges.length).toBeGreaterThan(0);
    const center = medianHedges[0]!.reduce(
      (sum, point) => ({ x: sum.x + point.x / medianHedges[0]!.length, y: sum.y + point.y / medianHedges[0]!.length }),
      { x: 0, y: 0 },
    );
    expect(walk.walkable(center)).toBe(false);
    // Bồn hoa cổng chào vẫn chặn đi bộ
    const gate = HANOI_GATES[0]!;
    expect(walk.walkable(courtPoint(gate, COURT_PLANTERS[0]!.x, COURT_PLANTERS[0]!.z))).toBe(false);
  });

  it("chặn dây nhung và chậu cọ trong Cung Giải Trí, và cho lộn qua đồ thấp trong nhà", () => {
    // Dây nhung chắn Sảnh Tỷ Phú và 4 chậu cọ góc phòng phải chặn người đi bộ
    expect(interiorWalkable("khu_tro_choi", { x: 14.6, y: 10.6 })).toBe(false);
    expect(interiorWalkable("khu_tro_choi", { x: 2, y: 28.5 })).toBe(false);

    // Lộn qua dây nhung trong Cung Giải Trí
    const rope = findInteriorVault("khu_tro_choi", { x: 14.6, y: 11.4 }, { x: 0, y: -1 });
    expect(rope).not.toBeNull();
    expect(rope!.landing.y).toBeLessThan(10.4);
    expect(interiorWalkable("khu_tro_choi", rope!.landing)).toBe(true);

    // Không lộn qua chậu cọ cao trong Cung Giải Trí
    expect(findInteriorVault("khu_tro_choi", { x: 3.1, y: 28.5 }, { x: -1, y: 0 })).toBeNull();

    // Lộn qua sofa trong Showroom, nhưng không lộn qua sân khấu hoặc quầy lễ tân
    const sofa = findInteriorVault("showroom_oto", { x: 34.3, y: 25.9 }, { x: 0, y: 1 });
    expect(sofa).not.toBeNull();
    expect(sofa!.landing.y).toBeGreaterThan(27.5);
    expect(interiorWalkable("showroom_oto", sofa!.landing)).toBe(true);
    expect(findInteriorVault("showroom_oto", { x: 8, y: 27.1 }, { x: 0, y: 1 })).toBeNull();

    // Lộn qua sofa trong phòng thú y, nhưng không lộn qua quầy hoặc trường thi
    const vetSofa = findInteriorVault("thu_y", { x: 16.5, y: 11.4 }, { x: 0, y: 1 });
    expect(vetSofa).not.toBeNull();
    expect(interiorWalkable("thu_y", vetSofa!.landing)).toBe(true);
    expect(findInteriorVault(DRIVING_GROUND.code, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeNull();
  });
});
