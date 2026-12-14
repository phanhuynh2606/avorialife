import { describe, expect, it } from "vitest";
import {
  hanoiNavLaneOffset,
  roadWidth,
  toHanoiWorld,
} from "@avoria/game-config";
import { offsetNavTrail } from "../src/hanoi/nav-trail-lanes";

const width = roadWidth("primary");
const lane = width / 4;
const east = [
  { x: -20, y: 0 },
  { x: 0, y: 0 },
];
const majorRoad = () => lane;

describe("làn mũi tên chỉ đường 3D", () => {
  it("dời sang phải theo hướng chạy trên cả hai chiều", () => {
    expect(offsetNavTrail(east, true, majorRoad)).toEqual([
      { x: -20, y: lane },
      { x: 0, y: lane },
    ]);
    expect(offsetNavTrail(east.toReversed(), true, majorRoad)).toEqual([
      { x: 0, y: -lane },
      { x: -20, y: -lane },
    ]);
  });

  it.each([
    ["trái", -1],
    ["phải", 1],
  ] as const)("nối cung khi rẽ %s", (_, side) => {
    const route = [...east, { x: 0, y: side * 20 }];
    const points = offsetNavTrail(route, true, majorRoad);
    const entry = points[1]!;
    const exit = points.at(-2)!;
    const middle = points[Math.floor(points.length / 2)]!;
    expect(points[0]).toEqual({ x: -20, y: lane });
    expect(points.at(-1)).toEqual({ x: -side * lane, y: side * 20 });
    expect(points.length).toBeGreaterThan(4);
    expect(entry.y).toBe(lane);
    expect(exit.x).toBe(-side * lane);
    expect(
      Math.abs(
        (exit.x - entry.x) * (middle.y - entry.y) -
          (exit.y - entry.y) * (middle.x - entry.x),
      ),
    ).toBeGreaterThan(1);
    expect(
      points.every(
        ({ x, y }) => Math.min(Math.abs(x), Math.abs(y)) < width / 2,
      ),
    ).toBe(true);
    expect(route[1]).toEqual({ x: 0, y: 0 });
  });

  it("giữ tuyến đi bộ và tim đường trên phố một chiều, ngõ hoặc đường dịch vụ", () => {
    expect(offsetNavTrail(east, false, majorRoad)).toBe(east);
    for (const road of [
      { id: 1, kind: "ngo" },
      { id: 2, kind: "service" },
      { id: 3, kind: "primary", oneway: -1 as const },
      { id: 674, kind: "secondary" },
    ]) {
      const offset = hanoiNavLaneOffset({ ...road, line: east });
      expect(offset).toBe(0);
      expect(offsetNavTrail(east, true, () => offset)).toEqual(east);
    }
  });

  it("nối mượt khi đường hai chiều thu hẹp mà không sửa tuyến gốc", () => {
    const narrow = roadWidth("residential") / 4;
    const route = [...east, { x: 20, y: 0 }];
    const points = offsetNavTrail(route, true, (a) =>
      a.x < 0 ? lane : narrow,
    );
    expect(points[0]!.y).toBe(lane);
    expect(points.at(-1)!.y).toBe(narrow);
    expect(points.some((p) => p.y > narrow && p.y < lane)).toBe(true);
    for (let i = 1; i < points.length; i++) {
      expect(points[i]!.x).toBeGreaterThan(points[i - 1]!.x);
      expect(points[i]!.y).toBeLessThanOrEqual(points[i - 1]!.y);
    }
    expect(route.map((p) => p.y)).toEqual([0, 0, 0]);
  });

  it("giữ nguyên đoạn nối chưa thuộc tim đường", () => {
    const start = { x: -20, y: 4 };
    const end = { x: 0, y: 4 };
    const points = offsetNavTrail([start, ...east, end], true, (a, b) =>
      a.y === b.y ? lane : 0,
    );
    expect(points.slice(0, 2)).toEqual([start, east[0]]);
    expect(points.slice(-2)).toEqual([east[1], end]);
  });

  it("nhận đoạn bắt đầu giữa một cạnh đồ thị phố Tràng Tiền", () => {
    const from = toHanoiWorld({ x: 340.395, y: 343.715 });
    const to = toHanoiWorld({ x: 353.63, y: 347.79 });
    const points = offsetNavTrail([from, to], true);
    const dx = to.x - from.x,
      dy = to.y - from.y;
    const shift = points[0]!;
    expect(
      (dx * (shift.y - from.y) - dy * (shift.x - from.x)) / Math.hypot(dx, dy),
    ).toBeCloseTo(roadWidth("secondary") / 4);
    expect(points).toHaveLength(2);
  });
});
