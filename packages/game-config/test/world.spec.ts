import { describe, expect, it } from "vitest";
import {
  BUILDINGS,
  NPCS,
  OBSTACLES,
  PIER,
  POIS,
  SPAWN_POINT,
  WORLD_CONFIG,
  ZONES,
  distance,
  isNearPoi,
  isPathWalkable,
  isWalkable,
  zoneAt,
  type Rect,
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

  it("không đi xuyên qua vật cản mỏng (isPathWalkable lấy mẫu 0,25 m)", () => {
    // Gốc cây / cột đèn mỏng < 1 m: đứng bên này đi thẳng sang bên kia phải bị chặn
    expect(isPathWalkable({ x: 244, y: 96.5 }, { x: 244, y: 98.7 })).toBe(false);
    expect(isPathWalkable({ x: 200, y: 140 }, { x: 200, y: 142 })).toBe(true);
  });

  it("nhà không đè lên nhau, POI nào có nhà đúng 1 nhà", () => {
    const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    BUILDINGS.forEach((a, i) => BUILDINGS.slice(i + 1).forEach((b) => expect(overlap(a.rect, b.rect), JSON.stringify([a, b])).toBe(false)));
    for (const b of BUILDINGS.filter((b) => b.poi)) expect(POIS.some((p) => p.code === b.poi), b.poi).toBe(true);
  });

  it("từ điểm xuất hiện đi bộ tới được mọi POI, đầu cầu câu và qua cả 2 zone", () => {
    // loang lưới 1 m từ SPAWN_POINT: POI bị nhà bao kín thì test này bắt được, test "đứng được" thì không
    const W = WORLD_CONFIG.width, H = WORLD_CONFIG.height;
    const seen = new Uint8Array(W * H);
    const queue = [Math.floor(SPAWN_POINT.x) + Math.floor(SPAWN_POINT.y) * W];
    seen[queue[0]!] = 1;
    while (queue.length) {
      const c = queue.pop()!;
      const x = c % W, y = Math.floor(c / W);
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
        const n = nx + ny * W;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen[n] || !isWalkable({ x: nx + 0.5, y: ny + 0.5 })) continue;
        seen[n] = 1;
        queue.push(n);
      }
    }
    const reach = (p: { x: number; y: number }) => seen[Math.floor(p.x) + Math.floor(p.y) * W] === 1;
    for (const p of POIS) expect(reach(p.at), p.code).toBe(true);
    expect(reach({ x: PIER.x + 2, y: 159 })).toBe(true);
    expect(reach({ x: 300, y: 104 })).toBe(true);
  });
});
