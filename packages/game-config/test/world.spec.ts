import { describe, expect, it } from "vitest";
import {
  NPCS,
  POIS,
  SPAWN_POINT,
  WORLD_CONFIG,
  ZONES,
  distance,
  isNearPoi,
  isWalkable,
  zoneAt,
} from "../src/world";

// Mọi luật khoảng cách PD-03 đo từ Cổng Xóm Vườn (nơi người chơi bước ra phố)
const gate = POIS.find((p) => p.code === "cong_xom_vuon")!.at;

describe("Bản đồ P1 (task 53, PD-03)", () => {
  it("điểm dùng hằng ngày ≤ 160 m, mọi POI P1 ≤ 400 m tính từ Cổng", () => {
    for (const p of POIS.filter((p) => p.phase !== 2)) {
      const d = distance(gate, p.at);
      expect(d, p.code).toBeLessThanOrEqual(WORLD_CONFIG.poiMaxDistance);
      if (p.daily) expect(d, p.code).toBeLessThanOrEqual(WORLD_CONFIG.dailyMaxDistance);
    }
  });

  it("POI nằm đúng zone khai báo, đứng được; điểm xuất hiện đứng được", () => {
    for (const p of POIS) {
      expect(zoneAt(p.at), p.code).toBe(p.zoneId);
      expect(isWalkable(p.at), p.code).toBe(true);
    }
    expect(zoneAt(SPAWN_POINT)).toBe(SPAWN_POINT.zoneId);
    expect(isWalkable(SPAWN_POINT)).toBe(true);
  });

  it("mã POI/NPC không trùng, NPC đứng ở POI có thật", () => {
    expect(new Set(POIS.map((p) => p.code)).size).toBe(POIS.length);
    expect(new Set(NPCS.map((n) => n.code)).size).toBe(NPCS.length);
    for (const n of NPCS)
      for (const s of n.schedule) expect(POIS.some((p) => p.code === s.poi), n.code).toBe(true);
  });

  it("2 zone liền nhau phủ kín chiều ngang bản đồ, ra mép là không đi được", () => {
    const total = Object.values(ZONES).reduce((s, z) => s + z.bounds.w, 0);
    expect(total).toBe(WORLD_CONFIG.width);
    expect(zoneAt({ x: 299.9, y: 80 })).toBe("z1_xom_cho");
    expect(zoneAt({ x: 300, y: 80 })).toBe("z2_ben_sen");
    expect(isWalkable({ x: -1, y: 80 })).toBe(false);
    expect(isWalkable({ x: 500, y: 158 })).toBe(false);
  });

  it("đi bộ Cổng → Quảng trường ≈ 3 phút 40 như 28.6", () => {
    const sq = POIS.find((p) => p.code === "quang_truong")!.at;
    expect(distance(gate, sq) / WORLD_CONFIG.walkSpeed).toBeCloseTo(220, -1);
    expect(isNearPoi({ x: 165, y: 130 }, "tiem_tien_loi")).toBe(true);
    expect(isNearPoi({ x: 180, y: 130 }, "tiem_tien_loi")).toBe(false);
  });
});
