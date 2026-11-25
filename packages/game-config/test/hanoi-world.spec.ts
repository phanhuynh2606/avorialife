import { describe, expect, it } from "vitest";
import {
  HANOI_MAP,
  HANOI_GATES,
  HANOI_AMBIENT_NPCS,
  HANOI_PORTALS,
  HANOI_SHOPS,
  HANOI_STALLS,
  STALL_Z,
  HANOI_WALK,
  POIS,
  SPAWN_POINT,
  WORLD_CONFIG,
  THE_HUC,
  CONVENIENCE_STORES,
  serviceLots,
  hanoiSurfaceAt,
  findCityRoute,
  isWalkable,
  isPathWalkable,
  isNearPoi,
  zoneAt,
  toHanoiWorld,
  fromHanoiWorld,
  hanoiWorldHeight,
  gateSpawn,
  courtPoint,
  GATE_Z,
} from "../src";
import snapshot from "../../../apps/web/public/maps/hanoi-preview.json";

describe("Hanoi main city", () => {
  it("uses the exact lab snapshot and reversible world coordinates", () => {
    expect(HANOI_MAP).toEqual(snapshot);
    expect(fromHanoiWorld(toHanoiWorld(THE_HUC.shore))).toEqual(THE_HUC.shore);
    expect(zoneAt(SPAWN_POINT)).toBe(SPAWN_POINT.zoneId);
    expect(isWalkable(SPAWN_POINT)).toBe(true);
    expect(zoneAt({ x: NaN, y: 2 })).toBeNull();
    expect(isPathWalkable(SPAWN_POINT, { x: NaN, y: 2 })).toBe(false);
    expect(findCityRoute(SPAWN_POINT, { x: Infinity, y: 2 })).toEqual([]);
    expect(isWalkable({ x: WORLD_CONFIG.width + 1, y: 20 })).toBe(false);
  });
  it("keeps all four return portals and shop approaches reachable", () => {
    for (const gate of HANOI_GATES) {
      const from = toHanoiWorld(gateSpawn(gate));
      const portal = HANOI_PORTALS.find((p) => p.id === gate.id)!;
      expect(portal.at).toEqual(toHanoiWorld(courtPoint(gate, 0, GATE_Z)));
      const shops = HANOI_SHOPS.filter((shop) => shop.gate === gate.id);
      expect(shops.map((shop) => shop.at)).toEqual(
        HANOI_STALLS.map((stall) =>
          toHanoiWorld(courtPoint(gate, stall.x, STALL_Z + 1.85)),
        ),
      );
      expect(
        Math.hypot(
          shops[0]!.at.x - shops[1]!.at.x,
          shops[0]!.at.y - shops[1]!.at.y,
        ),
      ).toBeGreaterThan(10);
      for (const to of [
        portal.at,
        ...HANOI_SHOPS.filter((s) => s.gate === gate.id).map((s) => s.at),
      ]) {
        const route = findCityRoute(from, to);
        expect(
          route.length,
          `${gate.id}: ${JSON.stringify(to)}`,
        ).toBeGreaterThan(1);
        for (let i = 1; i < route.length; i++)
          expect(isPathWalkable(route[i - 1]!, route[i]!)).toBe(true);
      }
      for (const shop of HANOI_SHOPS.filter((s) => s.gate === gate.id))
        expect(isNearPoi(shop.at, shop.code)).toBe(true);
    }
  });
  it("exposes every existing service at a walkable point with the matching zone", () => {
    for (const poi of POIS) {
      expect(isWalkable(poi.at), poi.code).toBe(true);
      expect(zoneAt(poi.at), poi.code).toBe(poi.zoneId);
      expect(isNearPoi(poi.at, poi.code), poi.code).toBe(true);
    }
  });
  it("uses the same bridge collision and foot height for server and local/remote avatars", () => {
    const a = toHanoiWorld(THE_HUC.shore),
      b = toHanoiWorld(THE_HUC.island);
    expect(isPathWalkable(a, b)).toBe(true);
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    expect(hanoiWorldHeight(middle.x, middle.y)).toBeGreaterThan(1);
    expect(isWalkable(toHanoiWorld({ x: 130, y: 0 }))).toBe(false);
    expect(HANOI_WALK.walkable(fromHanoiWorld(a))).toBe(isWalkable(a));
  });
  it("places every service lot off carriageways and spaced at least 40 m apart", () => {
    const entries = Object.entries(serviceLots);
    for (const [code, [x, y]] of entries) {
      expect(hanoiSurfaceAt({ x, y }), `${code} surface`).not.toBe("road");
    }
    for (let i = 0; i < entries.length; i++) {
      for (let j = i + 1; j < entries.length; j++) {
        const [a, [ax, ay]] = entries[i]!;
        const [b, [bx, by]] = entries[j]!;
        expect(
          Math.hypot(ax - bx, ay - by),
          `${a} <-> ${b}`,
        ).toBeGreaterThanOrEqual(40);
      }
    }
  });
  it("places every ambient street NPC and patrol route on walkable non-road ground", () => {
    expect(HANOI_AMBIENT_NPCS.length).toBeGreaterThanOrEqual(15);
    for (const npc of HANOI_AMBIENT_NPCS) {
      const start = toHanoiWorld({ x: npc.x, y: npc.y });
      expect(isWalkable(start), `${npc.id} start`).toBe(true);
      expect(hanoiSurfaceAt({ x: npc.x, y: npc.y }), `${npc.id} surface`).not.toBe("road");
      if (npc.patrol) {
        const endLocal = {
          x: npc.x + npc.patrol[0],
          y: npc.y + npc.patrol[1],
        };
        const end = toHanoiWorld(endLocal);
        expect(isPathWalkable(start, end), `${npc.id} patrol`).toBe(true);
        expect(hanoiSurfaceAt(endLocal), `${npc.id} patrol surface`).not.toBe("road");
      }
    }
  });
  it("allows walking straight into both convenience store interiors while blocking walls", () => {
    for (const store of CONVENIENCE_STORES) {
      const cos = Math.cos(store.rotY);
      const sin = Math.sin(store.rotY);
      const local = (lx: number, lz: number) =>
        toHanoiWorld({
          x: store.x + lx * cos + lz * sin,
          y: store.y - lx * sin + lz * cos,
        });
      const outside = local(0, store.depth / 2 + 1.4);
      const inside = local(0, 0);
      const backWall = local(0, -store.depth / 2 + 0.12);
      expect(isWalkable(outside), `${store.id} outside`).toBe(true);
      expect(isWalkable(inside), `${store.id} inside`).toBe(true);
      expect(isPathWalkable(outside, inside), `${store.id} door entry`).toBe(true);
      expect(isNearPoi(inside, "tiem_tien_loi"), `${store.id} interaction`).toBe(true);
      expect(isWalkable(backWall), `${store.id} back wall blocked`).toBe(false);
    }
  });
  it("routes vehicles along carriageways instead of cutting through lakeside park footpaths", () => {
    // Ngã tư Lê Thái Tổ × Hàng Khay (góc Tây Nam Hồ Gươm) -> Khu Trò Chơi / Bờ Đông
    const from = toHanoiWorld({ x: 60, y: 234 });
    const to = POIS.find((p) => p.code === "khu_tro_choi")!.at;
    const driveRoute = findCityRoute(from, to, true);
    expect(driveRoute.length).toBeGreaterThan(2);
    for (let i = 1; i < driveRoute.length; i++)
      expect(isPathWalkable(driveRoute[i - 1]!, driveRoute[i]!)).toBe(true);
    // Các đoạn giữa hành trình (bỏ 2 đoạn đầu/cuối nối lề đường vào đích) phải bám đường xe chạy, không chui qua lối đi bộ công viên
    const mid = driveRoute.slice(2, -2);
    expect(mid.length).toBeGreaterThan(0);
    const roadPoints = mid.filter((p) => hanoiSurfaceAt(fromHanoiWorld(p)) === "road").length;
    expect(roadPoints / mid.length).toBeGreaterThan(0.8);
  });
});
