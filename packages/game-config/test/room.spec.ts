import { expect, it } from "vitest";
import { FURNITURE, START_ROOM, roomError } from "../src/room";
it("preserves starter layout at all house tiers", () => {
  for (const tier of [1, 2, 3])
    for (const p of START_ROOM)
      expect(roomError(tier, p, START_ROOM)).toBeNull();
  expect(FURNITURE.filter((i) => i.xu).map((i) => i.level)).toEqual([
    21, 22, 23, 24, 26, 27, 29, 31, 32, 34, 36, 37, 39,
  ]);
});
it("checks rotated edges, occupied cells, door and mounting", () => {
  const check = (x: number, z: number, rot = 0, code = "table") =>
    roomError(1, { code, x, z, rot }, START_ROOM);
  expect(check(10, 2)).toBeTruthy();
  expect(check(10, 2, 1)).toBeNull();
  expect(check(2, 2)).toBeTruthy();
  expect(check(5, 10)).toBeTruthy();
  expect(check(1, 1, 0, "print")).toBeTruthy();
  expect(check(1, 0, 0, "print")).toBeNull();
  expect(check(2, 2, 0, "light")).toBeNull();
});

it("checks floors, columns, kitchen and stairs", () => {
  const piece = { code: "chair", x: 1, z: 1, rot: 0, floor: 1 };
  expect(roomError(2, piece, START_ROOM)).toBeTruthy();
  expect(roomError(3, piece, START_ROOM)).toBeNull();
  expect(roomError(3, {...piece, z: 7}, [])).toBeTruthy();
  for (const [level, x] of [[2, 5], [3, 12], [3, 16]] as const)
    expect(roomError(level, {...piece, floor: 0, x, z: 2}, [])).toBeTruthy();
  // Đầu và chân cầu thang luôn trống để lên xuống được.
  expect(roomError(3, {...piece, x: 13, z: 0}, [])).toBeTruthy();
  expect(roomError(3, {...piece, floor: 0, x: 13, z: 8}, [])).toBeTruthy();
});
