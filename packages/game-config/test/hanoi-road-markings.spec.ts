import { describe, expect, it } from "vitest";
import {
  HANOI_MAP,
  ROAD_MARKING,
  planRoadMarkings,
  type HanoiPoint,
} from "../src";

const street = (id: number, from: number, to: number, oneway?: 1 | -1) => ({
  id,
  kind: "secondary",
  name: "Phố Đinh Tiên Hoàng",
  oneway,
  line: [
    { x: from, y: 0 },
    { x: to, y: 0 },
  ],
});
const branch = (id: number, x: number) => ({
  id,
  kind: "minor",
  line: [
    { x, y: 0 },
    { x, y: 55 },
  ],
});

function horizontalArrows(rings: HanoiPoint[][]) {
  return rings
    .filter((ring) => ring.length === 3)
    .flatMap(([left, tip, right]) => {
      const baseX = (left!.x + right!.x) / 2;
      const dx = tip!.x - baseX;
      if (Math.abs(dx) < 1) return [];
      return [
        {
          x: Math.round((tip!.x - 1.8 * Math.sign(dx)) * 10) / 10,
          y: tip!.y,
          direction: Math.sign(dx),
        },
      ];
    })
    .sort((a, b) => a.x - b.x || a.y - b.y);
}

describe("Vạch kẻ đường Hà Nội", () => {
  it("vẽ vạch tim đứt và vạch qua đường trong bản đồ", () => {
    const { yellow, zebras } = planRoadMarkings(HANOI_MAP.roads);
    expect(yellow.length).toBeGreaterThan(300);
    expect(zebras.length).toBeGreaterThan(40);
    for (const [a, b] of yellow)
      expect(Math.hypot(b!.x - a!.x, b!.y - a!.y)).toBeLessThanOrEqual(
        ROAD_MARKING.dash + 0.001,
      );
  });

  it("phủ vạch tim đứt trên cả phố hẹp và phố rộng, giữ pha khi mảnh OSM nối nhau", () => {
    for (const kind of ["minor", "primary", "service"]) {
      const { yellow, dashes } = planRoadMarkings([
        { ...street(1, 0, 7), kind },
        { ...street(2, 7, 18), kind },
      ]);
      expect(yellow.map(([a, b]) => [a!.x, b!.x])).toEqual([
        [0, 2.5],
        [6, 7],
        [7, 8.5],
        [12, 14.5],
      ]);
      expect(horizontalArrows(dashes)).toEqual([]);
    }
  });

  it("không kẻ vạch hoặc mũi tên trên ngõ, ngách hay lối đi bộ", () => {
    const roads = ["ngo", "ngach", "path"].map((kind, id) => ({
      ...street(id, 0, 150, 1),
      kind,
      generated: true,
    }));
    expect(planRoadMarkings(roads)).toEqual({
      dashes: [],
      yellow: [],
      zebras: [],
    });
  });

  it.each([1, -1] as const)(
    "mỗi làn một mũi tên trước/sau giao lộ và thêm một bộ giữa đoạn dài, chiều %s",
    (way) => {
      const main = [
        street(1, -90, 0, way),
        street(2, 0, 65, way),
        street(3, 65, 145, way),
        street(4, 145, 210, way),
      ];
      const marks = planRoadMarkings([...main, branch(5, 0), branch(6, 145)]);
      expect(horizontalArrows(marks.dashes)).toEqual(
        [-13.5, 13.5, 72.5, 131.5, 158.5].flatMap((x) =>
          [-2.5, 2.5].map((y) => ({ x, y, direction: way })),
        ),
      );
      expect(marks.yellow.every((ring) => ring.every((p) => p.y > 0))).toBe(
        true,
      );
      expect(planRoadMarkings(main).yellow).toEqual([]);
    },
  );

  it("đặt đúng một cặp mũi tên ngược chiều trên mỗi nhánh phố đã chuyển hai chiều", () => {
    const main = {
      ...street(1, -90, 90, 1),
      name: "Phố Ngô Quyền",
      line: [
        { x: -90, y: 0 },
        { x: 0, y: 0 },
        { x: 90, y: 0 },
      ],
    };
    const marks = planRoadMarkings([main, branch(2, 0)]);
    expect(horizontalArrows(marks.dashes)).toEqual(
      [-13.5, 13.5].flatMap((x) => [
        { x, y: -2.5, direction: -1 },
        { x, y: 2.5, direction: 1 },
      ]),
    );
    expect(marks.yellow.some(([a]) => a!.x < -15)).toBe(true);
    expect(marks.yellow.some(([a]) => a!.x > 15)).toBe(true);
    expect(
      marks.yellow
        .filter((ring) => Math.abs(ring[0]!.y) < 0.2)
        .every((ring) => ring.every((p) => Math.abs(p.x) >= 10.6)),
    ).toBe(true);
  });
});
