import { describe, expect, it } from "vitest";
import { INTERIORS, flightPoint, floorArrival, floorFlights, hallFloorHeight, hallStairDirection, interiorWalkable, onFlight, type GameHallDef } from "../src";

const hall = INTERIORS.khu_tro_choi as GameHallDef;
const [A, B] = hall.stairs as [(typeof hall.stairs)[0], (typeof hall.stairs)[0]];
const X = (A.c0 + A.c1) / 2; // giữa bề ngang thang (dựa tường phải, chạy theo y)
const walk = (room: number, x: number, y: number) => interiorWalkable("khu_tro_choi", { x, y }, 0.3, room);
const line = (room: number, x0: number, y0: number, x1: number, y1: number) => {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.1);
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
    expect(walk(room, x, y), `tầng ${room} (${x.toFixed(2)}, ${y.toFixed(2)})`).toBe(true);
  }
};

describe("cầu thang Cung Giải Trí nối tiếp các tầng", () => {
  it("tầng 1 chỉ có thang lên, tầng giữa có cả hai, tầng cao nhất chỉ có lỗ xuống", () => {
    expect(floorFlights(hall, 1)).toEqual({ up: A, down: undefined });
    expect(floorFlights(hall, 2)).toEqual({ up: B, down: A });
    expect(floorFlights(hall, 3)).toEqual({ up: undefined, down: B });
  });

  it("độ cao: lên thang cao dần; lỗ xuống từ 0 ở đầu thang tới -rise ở chân; tầng 3 không còn thang lên", () => {
    const mid = (f: typeof A) => ({ x: X, y: (f.from + f.to) / 2 });
    expect(hallFloorHeight(hall, 1, mid(A))).toBeCloseTo(A.rise / 2);
    expect(hallFloorHeight(hall, 2, mid(A))).toBeCloseTo(-A.rise / 2);
    expect(hallFloorHeight(hall, 2, mid(B))).toBeCloseTo(B.rise / 2);
    expect(hallFloorHeight(hall, 3, mid(B))).toBeCloseTo(-B.rise / 2);
    expect(hallFloorHeight(hall, 1, mid(B))).toBe(0);
    expect(hallFloorHeight(hall, 3, mid(A))).toBe(0);
  });

  it("tầng 1: từ cửa đi tới chân thang, có thể bước lên chiếu tới", () => {
    line(1, hall.door.x + 1, A.from + 0.9, X, A.from + 0.9);
    line(1, X, A.from + 0.9, X, floorArrival(hall, 1, 2).y);
    expect(walk(1, X, A.to - 2.15)).toBe(true);
    expect(walk(1, X, A.to - 2.55)).toBe(false);
    expect(walk(1, A.rail - 0.1, (A.from + A.to) / 2)).toBe(false);
    expect(walk(1, A.rail - 0.1, A.to - 1.1)).toBe(false);
  });

  it.each([1, 2])("tầng %i chỉ đổi cảnh khi đã đi qua cửa ở chiếu tới", (room) => {
    const stairs = hall.stairs[room - 1]!;
    const top = flightPoint(stairs, 1);
    const arrival = floorArrival(hall, room, room + 1);
    expect(hallStairDirection(hall, room, top)).toBe(0);
    expect(hallStairDirection(hall, room, arrival)).toBe(1);
    expect(hallFloorHeight(hall, room, arrival)).toBe(stairs.rise);
    expect(hallFloorHeight(hall, room + 1, arrival)).toBe(0);
    expect(walk(room, arrival.x, arrival.y)).toBe(true);
    expect(walk(room + 1, arrival.x, arrival.y)).toBe(true);
    expect(hallStairDirection(hall, room + 1, arrival)).toBe(0);
    expect(hallStairDirection(hall, room + 1, flightPoint(stairs, 0.05))).toBe(-1);
  });

  it("tầng 2: lên tới nơi đứng trên chiếu nghỉ phẳng, đi tiếp đoạn 2 lên được hoặc quay xuống lỗ thang", () => {
    const at = floorArrival(hall, 1, 2);
    expect(hallFloorHeight(hall, 2, at)).toBeCloseTo(0);
    // chiếu nghỉ ngang sàn rộng ≥ 1,5 m giữa đầu đoạn 1 và chân đoạn 2
    expect(Math.abs(A.to - B.from)).toBeGreaterThanOrEqual(1.5);
    expect(hallFloorHeight(hall, 2, { x: X, y: (A.to + B.from) / 2 })).toBe(0);
    line(2, at.x, at.y, X, floorArrival(hall, 2, 3).y); // lên tiếp tầng 3
    expect(onFlight(B, { x: X, y: B.to + 0.35 })!).toBeGreaterThan(0.92);
    line(2, at.x, at.y, X, A.from - 0.35); // quay xuống tầng 1
    expect(onFlight(A, { x: X, y: A.from - 0.35 })!).toBeLessThan(0.08);
    // từ sảnh tầng 2 bước ngang vào chiếu nghỉ
    const mid = (A.to + B.from) / 2;
    line(2, 37.6, 24.5, 37.6, mid);
    line(2, 37.6, mid, X, mid);
  });

  it("tầng 3: đi từ sàn vào đầu lỗ thang rồi xuống tới chân; xuống tới tầng 2 đứng ở chỗ nối", () => {
    line(3, X, B.to - 0.6, X, B.from - 0.35);
    expect(onFlight(B, { x: X, y: B.from - 0.35 })!).toBeLessThan(0.08);
    // xuống từ tầng 3 cũng đứng trên chiếu nghỉ tầng 2
    expect(hallFloorHeight(hall, 2, floorArrival(hall, 3, 2))).toBeCloseTo(0);
    expect(floorArrival(hall, 2, 1)).toEqual({ x: X, y: A.from });
    for (const [from, to] of [[1, 2], [2, 3], [3, 2], [2, 1]] as const) {
      const p = floorArrival(hall, from, to);
      expect(walk(to, p.x, p.y), `${from}→${to}`).toBe(true);
    }
  });
});
