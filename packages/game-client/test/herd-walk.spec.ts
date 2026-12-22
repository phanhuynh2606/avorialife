import { describe, expect, it } from "vitest";
import { makeRoam, newWalker, stepWalker, type Walker } from "../src/farm/herd-walk";

const wall = (x: number, z: number) => Math.abs(x - 2) < 0.6 && z < 5;
const roam = makeRoam([-4, 1, 6, 9], (x, z) => !wall(x, z), [0, 0.8]);
let seed = 5;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const run = (herd: Walker[], seconds: number, goHome: boolean, check?: (w: Walker) => void) => {
  for (let t = 0; t < seconds; t += 0.05)
    for (const w of herd) {
      stepWalker(w, roam, { dt: 0.05, speed: 0.5, body: 0.45, others: herd, goHome, rnd });
      check?.(w);
    }
};

describe("vật nuôi đi dạo", () => {
  it("ban ngày có đi lại nhưng không vào vật cản, không ra khỏi bãi", () => {
    const herd = [0, 1, 2, 3].map((i) => newWalker(roam, i, [i, -1], false));
    const from = herd.map(({ x, z }) => [x, z]);
    run(herd, 120, false, (w) => {
      expect(wall(w.x, w.z)).toBe(false);
      expect(w.x >= -4.1 && w.x <= 6.1 && w.z >= 0.9 && w.z <= 9.1).toBe(true);
    });
    expect(herd.some((w, i) => Math.hypot(w.x - from[i]![0]!, w.z - from[i]![1]!) > 1)).toBe(true);
  });

  it("tối về đúng chỗ nằm rồi ngủ, sáng lại ra ngoài", () => {
    const herd = [0, 1, 2, 3].map((i) => newWalker(roam, i, [i, -1], false));
    run(herd, 60, false);
    run(herd, 90, true);
    expect(herd.map(({ x, z, mode }) => [x, z, mode])).toEqual([0, 1, 2, 3].map((i) => [i, -1, "sleep"]));
    run(herd, 60, false);
    expect(herd.every(({ z }) => z > 0.7)).toBe(true);
  });

  it("tránh ra khi người chơi lại gần", () => {
    const [w] = [newWalker(roam, 0, [0, -1], false)];
    w!.x = -2; w!.z = 6; w!.wait = 99;
    for (let t = 0; t < 4; t += 0.05) stepWalker(w!, roam, { dt: 0.05, speed: 0.5, body: 0.45, others: [], goHome: false, scare: { x: -2, z: 6.3 }, rnd });
    expect(Math.hypot(w!.x + 2, w!.z - 6.3)).toBeGreaterThan(1);
  });
});
