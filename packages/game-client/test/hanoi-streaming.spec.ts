import { expect, it } from "vitest";
import { HANOI_MAP } from "@avoria/game-config";
import { npcInRange } from "../src/city";
import { buildHanoiGeometryData } from "../src/hanoi/hanoi-geometry-data";
import { geometryArrays, restoreGeometry } from "../src/geometry-transfer";
import { landmarkIsFar, landmarkLookaheadScore, preloadLandmarks } from "../src/hanoi/landmark-lookahead";
import { CHUNK, chunkCheckCycle, chunkCheckPhase } from "../src/hanoi/geometry-cells";

it("rải kiểm tra các lớp động trong mỗi chu kỳ, giữ hai lớp cửa sổ cùng pha", () => {
  const layers = ["buildings", "windows", "windows", "flags", "contact", "frontages", "signs"];
  const phases = layers.map(chunkCheckPhase);
  const checks = phases.map(() => 0);
  const last = phases.map(Math.floor);
  const frames = 12;
  for (let frame = 1; frame <= frames; frame++) {
    const elapsed = frame * CHUNK.checkEvery / frames;
    const changed = phases.map((phase, i) => {
      const cycle = chunkCheckCycle(elapsed, phase);
      if (cycle === last[i]) return false;
      last[i] = cycle;
      checks[i] = checks[i]! + 1;
      return true;
    });
    expect(changed.filter(Boolean).length).toBeLessThanOrEqual(2);
    expect(changed[1]).toBe(changed[2]);
  }
  expect(checks).toEqual(layers.map(() => 1));
});

it("transfers typed arrays and restores city cells without copying them or recomputing bounds", () => {
  const mainRoad = HANOI_MAP.roads.find(({ kind }) => kind === "primary")!;
  const parts = buildHanoiGeometryData({
    ...HANOI_MAP, roads: [...HANOI_MAP.roads.slice(0, 12), mainRoad], buildings: HANOI_MAP.buildings.slice(10, 35), greenery: [],
  }, "street");
  const ground = parts.findIndex(({ layer }) => layer === "ground");
  expect(ground).toBeGreaterThan(0);
  expect(parts.slice(0, ground).every(({ layer }) => layer === "roadsBy")).toBe(true);
  const source = parts.find((part) => part.layer === "buildings");
  expect(source && "cell" in source && source.cell).toBeTruthy();
  const transfer = geometryArrays(source!).map(({ array }) => array.buffer as ArrayBuffer);
  const received = structuredClone(source!, { transfer });
  const mesh = restoreGeometry(received);
  expect(source!.attributes.position!.array.byteLength).toBe(0);
  expect(mesh.getAttribute("position").array).toBe(received.attributes.position!.array);
  expect([...mesh.boundingSphere!.center.toArray(), mesh.boundingSphere!.radius]).toEqual(received.sphere);
  mesh.dispose();
});

it("looks ahead outside mount range only in the moving vehicle's corridor", () => {
  expect(landmarkLookaheadScore(290, 10, 1, 0, 15, 250)).toBeLessThan(Infinity);
  expect(landmarkLookaheadScore(290, 10, -1, 0, 15, 250)).toBe(Infinity);
  expect(landmarkLookaheadScore(290, 81, 1, 0, 15, 250)).toBe(Infinity);
  expect(landmarkLookaheadScore(290, 10, 1, 0, 5, 250)).toBeLessThan(Infinity);
  expect(landmarkLookaheadScore(290, 10, 1, 0, 2.5, 250)).toBe(Infinity);
});

it("keeps Near across the detail boundary until the exit threshold", () => {
  expect(landmarkIsFar(120 ** 2, 120, false)).toBe(false);
  expect(landmarkIsFar(121 ** 2, 120, false)).toBe(true);
  expect(landmarkIsFar(155 ** 2, 120, true)).toBe(false);
  expect(landmarkIsFar(156 ** 2, 120, true)).toBe(true);
});

it("preloads the three best distinct URLs without draining the queue on repeated forecasts", () => {
  const requested = new Set<string>();
  const calls: string[] = [];
  const candidates = ["d", "c", "b", "a", "a"].map((url, i) => ({ url, score: 5 - i }));
  for (let i = 0; i < 2; i++) preloadLandmarks(candidates, requested, (url) => calls.push(url));
  expect(calls).toEqual(["a", "b", "c"]);
});

it("keeps pooled NPCs visible within the hysteresis band after admission", () => {
  expect(npcInRange(59 ** 2, false)).toBe(true);
  expect(npcInRange(65 ** 2, false)).toBe(false);
  expect(npcInRange(65 ** 2, true)).toBe(true);
  expect(npcInRange(72 ** 2, true)).toBe(false);
});
