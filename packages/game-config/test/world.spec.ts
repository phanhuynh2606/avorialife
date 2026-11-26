import { describe, expect, it } from "vitest";
import {
  AVORIA_ROAD_NETWORK,
  BUILDINGS,
  CITY_DISTRICTS,
  CITY_PARK,
  CITY_SPACES,
  NPCS,
  OBSTACLES,
  PIER,
  POIS,
  ROADS,
  SPAWN_POINT,
  WORLD_CONFIG,
  CITY_TREES,
  CITY_SCENERY,
  STREET_LAMPS,
  ZONES,
  distance,
  findCityRoute,
  isNearPoi,
  isOnRoad,
  isPathWalkable,
  isWalkable,
  routeLength,
  zoneAt,
  type Rect,
} from "../src/world";

// Mọi luật khoảng cách PD-03 đo từ Cổng Xóm Vườn (nơi người chơi bước ra phố)
const gate = POIS.find((p) => p.code === "cong_xom_vuon")!.at;

describe("Bản đồ P1 (task 53, PD-03)", () => {
  it("sân công cộng và công viên được dành riêng, không bị nhà chiếm đất", () => {
    const overlaps = (a: Rect, b: Rect) =>
      a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    for (const space of [
      ...CITY_SPACES,
      { code: "cong_vien", rect: CITY_PARK },
    ]) {
      for (const building of BUILDINGS) {
        expect(
          overlaps(space.rect, building.rect),
          JSON.stringify({ space, building }),
        ).toBe(false);
      }
    }
    expect(new Set(CITY_SPACES.map((space) => space.code)).size).toBe(
      CITY_SPACES.length,
    );
    expect(new Set(CITY_DISTRICTS.map((district) => district.code)).size).toBe(
      CITY_DISTRICTS.length,
    );
  });

  it("hai sân chung có lối vào qua hẻm và tìm được đường từ cổng", () => {
    for (const code of ["san_chung_tay", "san_chung_dong"]) {
      const space = CITY_SPACES.find((s) => s.code === code)!;
      const target = {
        x: space.rect.x + space.rect.w / 2,
        y: space.rect.y + space.rect.h / 2,
      };
      const route = findCityRoute(SPAWN_POINT, target);
      expect(isWalkable(target)).toBe(true);
      for (let i = 1; i < route.length; i++)
        expect(isPathWalkable(route[i - 1]!, route[i]!), code).toBe(true);
    }
  });

  it("mọi nhánh đường nối tại nút giao, các cạnh nằm trên lòng đường", () => {
    const { nodes, segments, corridors } = AVORIA_ROAD_NETWORK;
    const byId = new Map(nodes.map(({ id, at }) => [id, at]));
    const adjacent = new Map(nodes.map(({ id }) => [id, new Set<string>()]));
    for (const edge of segments) {
      const from = byId.get(edge.from)!;
      const to = byId.get(edge.to)!;
      expect(edge.length).toBe(distance(from, to));
      expect(edge.length).toBeGreaterThan(0);
      adjacent.get(edge.from)!.add(edge.to);
      adjacent.get(edge.to)!.add(edge.from);
      for (let i = 0; i <= Math.ceil(edge.length); i++) {
        const t = i / Math.ceil(edge.length);
        const x = from.x + t * (to.x - from.x);
        const y = from.y + t * (to.y - from.y);
        expect(
          ROADS.some(
            (r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h,
          ),
          `${edge.from} → ${edge.to}: ${x},${y}`,
        ).toBe(true);
      }
    }
    expect(new Set(segments.map(({ corridor }) => corridor)).size).toBe(
      corridors.length,
    );
    const mainJunction = nodes.find(({ at }) => at.x === 300 && at.y === 104)!;
    expect(adjacent.get(mainJunction.id)?.size).toBeGreaterThanOrEqual(3);
    const reached = new Set([mainJunction.id]);
    const pending = [mainJunction.id];
    while (pending.length) {
      for (const next of adjacent.get(pending.pop()!)!) {
        if (!reached.has(next)) {
          reached.add(next);
          pending.push(next);
        }
      }
    }
    expect(reached.size).toBe(nodes.length);
  });

  it("nhà chừa lòng đường và tim mỗi nhánh đường đi thông suốt", () => {
    for (const road of ROADS) {
      for (const building of BUILDINGS) {
        const b = building.rect;
        expect(
          b.x < road.x + road.w &&
            road.x < b.x + b.w &&
            b.y < road.y + road.h &&
            road.y < b.y + b.h,
          JSON.stringify({ road, building }),
        ).toBe(false);
      }
      const horizontal = road.w > road.h;
      expect(
        isPathWalkable(
          {
            x: road.x + (horizontal ? 0.5 : road.w / 2),
            y: road.y + (horizontal ? road.h / 2 : 0.5),
          },
          {
            x: road.x + road.w - (horizontal ? 0.5 : road.w / 2),
            y: road.y + road.h - (horizontal ? road.h / 2 : 0.5),
          },
        ),
        JSON.stringify(road),
      ).toBe(true);
    }
  });

  // shortcut: A* toàn bản đồ chậm khi vitest chạy song song, cần tối ưu đồ thị nếu vượt 15 s
  it("A* vẫn tới mọi POI P1 bằng các đoạn hợp lệ sau khi đổi quy hoạch", () => {
    for (const poi of POIS.filter((p) => p.phase !== 2)) {
      const route = findCityRoute(SPAWN_POINT, poi.at);
      expect(route[0]).toEqual(SPAWN_POINT);
      expect(route.at(-1)).toEqual(poi.at);
      for (let i = 1; i < route.length; i++) {
        expect(isPathWalkable(route[i - 1]!, route[i]!), poi.code).toBe(true);
      }
    }
  }, 15000);

  it("điểm dùng hằng ngày ≤ 160 m, mọi POI P1 ≤ 400 m tính từ Cổng", () => {
    expect(WORLD_CONFIG.dailyMaxDistance).toBe(160);
    expect(WORLD_CONFIG.poiMaxDistance).toBe(400);
    for (const p of POIS.filter((p) => p.phase !== 2)) {
      const d = distance(gate, p.at);
      expect(d, p.code).toBeLessThanOrEqual(WORLD_CONFIG.poiMaxDistance);
      if (p.daily)
        expect(d, p.code).toBeLessThanOrEqual(WORLD_CONFIG.dailyMaxDistance);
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
      for (const s of n.schedule)
        expect(
          POIS.some((p) => p.code === s.poi),
          n.code,
        ).toBe(true);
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
    const lamp = STREET_LAMPS[0]!;
    expect(
      isPathWalkable(
        { x: lamp.x, y: lamp.y - 0.8 },
        { x: lamp.x, y: lamp.y + 0.8 },
      ),
    ).toBe(false);
    expect(isPathWalkable({ x: 200, y: 140 }, { x: 200, y: 142 })).toBe(true);
  });

  it("cây trang trí tạm ẩn không để lại collider vô hình; vẫn giữ tọa độ để phục hồi", () => {
    expect(CITY_SCENERY.treesEnabled).toBe(false);
    expect(CITY_TREES.length).toBeGreaterThan(0);
    expect(isPathWalkable({ x: 244, y: 96.5 }, { x: 244, y: 98.7 })).toBe(true);
  });

  it("nhà không đè lên nhau, POI nào có nhà đúng 1 nhà", () => {
    const overlap = (a: Rect, b: Rect) =>
      a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    BUILDINGS.forEach((a, i) =>
      BUILDINGS.slice(i + 1).forEach((b) =>
        expect(overlap(a.rect, b.rect), JSON.stringify([a, b])).toBe(false),
      ),
    );
    for (const b of BUILDINGS.filter((b) => b.poi))
      expect(
        POIS.some((p) => p.code === b.poi),
        b.poi,
      ).toBe(true);
  });

  it("từ điểm xuất hiện đi bộ tới được mọi POI, đầu cầu câu và qua cả 2 zone", () => {
    // loang lưới 1 m từ SPAWN_POINT: POI bị nhà bao kín thì test này bắt được, test "đứng được" thì không
    const W = WORLD_CONFIG.width,
      H = WORLD_CONFIG.height;
    const seen = new Uint8Array(W * H);
    const queue = [Math.floor(SPAWN_POINT.x) + Math.floor(SPAWN_POINT.y) * W];
    seen[queue[0]!] = 1;
    while (queue.length) {
      const c = queue.pop()!;
      const x = c % W,
        y = Math.floor(c / W);
      for (const [nx, ny] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ] as const) {
        const n = nx + ny * W;
        if (
          nx < 0 ||
          ny < 0 ||
          nx >= W ||
          ny >= H ||
          seen[n] ||
          !isWalkable({ x: nx + 0.5, y: ny + 0.5 })
        )
          continue;
        seen[n] = 1;
        queue.push(n);
      }
    }
    const reach = (p: { x: number; y: number }) =>
      seen[Math.floor(p.x) + Math.floor(p.y) * W] === 1;
    for (const p of POIS) expect(reach(p.at), p.code).toBe(true);
    expect(reach({ x: PIER.x + 2, y: 159 })).toBe(true);
    expect(reach({ x: 300, y: 104 })).toBe(true);
  });

  it("findCityRoute bám đường (ROADS), né vật cản và tính đúng routeLength", () => {
    const tiemMay = POIS.find((p) => p.code === "tiem_may")!.at;
    const route = findCityRoute(SPAWN_POINT, tiemMay);
    expect(route.length).toBeGreaterThanOrEqual(3);
    expect(route[0]).toEqual(SPAWN_POINT);
    expect(route[route.length - 1]).toEqual(tiemMay);
    for (let i = 1; i < route.length; i++) {
      expect(isPathWalkable(route[i - 1]!, route[i]!)).toBe(true);
    }
    const midPointsOnRoad = route
      .slice(1, -1)
      .filter((p) => isOnRoad(p)).length;
    expect(midPointsOnRoad).toBeGreaterThanOrEqual(2);
    expect(routeLength(route)).toBeGreaterThanOrEqual(
      distance(SPAWN_POINT, tiemMay),
    );
  });
});
