import {
  HANOI_MAP,
  HANOI_WALK,
  hanoiSurfaceAt,
  isPedestrianPath,
  roadWidth,
} from "@avoria/game-config";
import { describe, expect, it } from "vitest";

import { frontFrame, isOpenShop } from "../src/hanoi/hanoi-houses";
import {
  DISTRICT_TREE_PIT_WIDTH,
  planDistrictTrees,
} from "../src/hanoi/street-trees-plan";

const vehicleRoads = HANOI_MAP.roads.filter(
  ({ kind }) => !isPedestrianPath(kind),
);
const spans = vehicleRoads.flatMap(({ line, kind, name }) =>
  line.slice(1).flatMap((b, i) => {
    const a = line[i]!;
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    return length
      ? [{ a, dx, dy, length, halfWidth: roadWidth(kind) / 2, name }]
      : [];
  }),
);
const nodes = new Map<string, { x: number; y: number; degree: number }>();
for (const { line } of vehicleRoads) {
  line.forEach(({ x, y }, i) => {
    const key = `${Math.round(x)}:${Math.round(y)}`;
    const degree =
      (nodes.get(key)?.degree ?? 0) +
      (i === 0 || i === line.length - 1 ? 1 : 2);
    nodes.set(key, { x, y, degree });
  });
}
const junctions = [...nodes.values()].filter(({ degree }) => degree >= 3);

function nearestRoad(x: number, y: number) {
  return spans.reduce(
    (nearest, span) => {
      const { a, dx, dy, length, halfWidth } = span;
      const t = Math.max(
        0,
        Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / length ** 2),
      );
      const fromX = x - a.x - t * dx,
        fromY = y - a.y - t * dy;
      const gap = Math.hypot(fromX, fromY) - halfWidth;
      return gap < nearest.gap
        ? { gap, fromX, fromY, name: span.name }
        : nearest;
    },
    {
      gap: Infinity,
      fromX: 0,
      fromY: 0,
      name: undefined as string | undefined,
    },
  );
}

describe("hàng cây phố Hà Nội", () => {
  const trees = planDistrictTrees();

  it("ổn định giữa các lần gọi và giữ các loài đặc trưng ở đúng phố", () => {
    expect(trees.length).toBeGreaterThan(0);
    expect(planDistrictTrees()).toEqual(trees);
    const speciesByStreet = trees.map(({ kind, x, z }) => [
      kind,
      nearestRoad(x, z).name,
    ]);
    expect(speciesByStreet).toContainEqual(["sau", "Phố Lý Thái Tổ"]);
    expect(speciesByStreet).toContainEqual(["sau", "Phố Lê Thái Tổ"]);
    expect(speciesByStreet).toContainEqual(["bang", "Phố Tràng Thi"]);
    expect(speciesByStreet).toContainEqual(["hoasua", "Phố Quang Trung"]);
    expect(speciesByStreet).toContainEqual(["willow", "Phố Tràng Tiền"]);
    expect(speciesByStreet).toContainEqual(["locvung", "Phố Đinh Tiên Hoàng"]);
  });

  it("giữ toàn bộ ô gốc trên hè, xa lòng đường và chừa dải đi bộ 1,2 m", () => {
    const half = DISTRICT_TREE_PIT_WIDTH / 2;
    for (const { x, z, yaw } of trees) {
      const { fromX, fromY } = nearestRoad(x, z);
      const distance = Math.hypot(fromX, fromY);
      const nx = fromX / distance,
        ny = fromY / distance;
      expect(hanoiSurfaceAt({ x, y: z })).toBe("sidewalk");
      for (const u of [-half, half]) {
        for (const v of [-half, half]) {
          const px = x + u * Math.cos(yaw) + v * Math.sin(yaw);
          const py = z - u * Math.sin(yaw) + v * Math.cos(yaw);
          expect(hanoiSurfaceAt({ x: px, y: py })).toBe("sidewalk");
          expect(nearestRoad(px, py).gap).toBeGreaterThanOrEqual(0.4);
          expect(
            junctions.every((j) => Math.hypot(j.x - px, j.y - py) >= 8),
          ).toBe(true);
        }
      }
      for (const u of [-half, 0, half]) {
        const at = (v: number) => ({
          x: x - ny * u + nx * v,
          y: z + nx * u + ny * v,
        });
        expect(HANOI_WALK.clear(at(half), at(half + 1.2))).toBe(true);
        for (let i = 0; i <= 8; i++) {
          expect(hanoiSurfaceAt(at(half + (1.2 * i) / 8))).toBe("sidewalk");
        }
      }
      expect(
        HANOI_MAP.lots?.some(
          ({ entrance }) =>
            Math.hypot(entrance.x - x, entrance.y - z) < 2 + half,
        ),
      ).toBe(false);
    }
  });

  it("để trống lối vào ngõ và toàn bộ khẩu độ của cửa hàng mở", () => {
    const entries = HANOI_MAP.buildings
      .filter(
        (house) =>
          house.front !== undefined &&
          (house.ngo || (!house.hidden3d && isOpenShop(house))),
      )
      .map(frontFrame);
    expect(entries.length).toBeGreaterThan(0);
    const halfDiagonal = DISTRICT_TREE_PIT_WIDTH / Math.SQRT2;
    for (const { x, z } of trees) {
      expect(
        entries.some(({ a, len, ux, uy, nx, ny }) => {
          const dx = x - a.x,
            dy = z - a.y;
          const u = dx * ux + dy * uy;
          const depth = dx * nx + dy * ny;
          return (
            depth >= 0 &&
            depth < 6 &&
            u > -halfDiagonal &&
            u < len + halfDiagonal
          );
        }),
      ).toBe(false);
    }
  });
});
