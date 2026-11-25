import {
  HANOI_MAP,
  HANOI_SURFACE,
  hanoiSurfaceAt,
  isPedestrianPath,
  roadWidth,
  type HanoiPoint,
} from "@avoria/game-config";
import { expect, it } from "vitest";
import { planDistrictSigns } from "../src/hanoi/district-signs";

it("plans stable district signs and preserves the trades on represented craft streets", () => {
  const signs = planDistrictSigns();
  const faces = signs.filter((sign) => !sign.vertical);
  expect(faces.length).toBeGreaterThan(0);
  expect(signs.some((sign) => sign.vertical && sign.h > sign.w)).toBe(true);
  expect(faces.some(({ text }) => text.startsWith("TƠ LỤA"))).toBe(true);
  expect(faces.some(({ text }) => text.startsWith("VẢI"))).toBe(true);
  expect(new Set(faces.map(({ bg }) => bg)).size).toBeGreaterThanOrEqual(5);
  expect(planDistrictSigns()).toEqual(signs);
});

it("keeps every projected sign over the sidewalk, clear of roads, junctions and entrances", () => {
  const nodes = new Map<string, { point: HanoiPoint; degree: number }>();
  const roads = HANOI_MAP.roads.filter(({ kind }) => !isPedestrianPath(kind));
  const edges = roads.flatMap(({ line, kind }) =>
    line.slice(1).map((b, i) => {
      const a = line[i]!;
      return {
        a,
        b,
        dx: b.x - a.x,
        dy: b.y - a.y,
        radius: roadWidth(kind) / 2,
      };
    }),
  );
  for (const { line, kind } of roads) {
    if (kind === "service" || line.length < 2) continue;
    for (const [i, point] of line.entries()) {
      const key = `${Math.round(point.x)}:${Math.round(point.y)}`;
      const degree = i === 0 || i === line.length - 1 ? 1 : 2;
      nodes.set(key, { point, degree: (nodes.get(key)?.degree ?? 0) + degree });
    }
  }
  const junctions = [...nodes.values()].filter(({ degree }) => degree >= 3);

  for (const sign of planDistrictSigns()) {
    expect(sign.y - sign.h / 2 - HANOI_SURFACE.sidewalk).toBeGreaterThanOrEqual(
      2.6,
    );
    expect(sign.y + sign.h / 2 - HANOI_SURFACE.sidewalk).toBeLessThanOrEqual(6);
    const normal = sign.vertical ? sign.yaw - Math.PI / 2 : sign.yaw;
    for (const offset of [
      -sign.w / 2,
      -sign.w / 4,
      0,
      sign.w / 4,
      sign.w / 2,
    ]) {
      const x = sign.x + Math.cos(sign.yaw) * offset;
      const y = sign.z - Math.sin(sign.yaw) * offset;
      for (const walk of [0, 0.3, 0.6, 0.9, 1.2]) {
        expect(
          hanoiSurfaceAt({
            x: x + Math.sin(normal) * walk,
            y: y + Math.cos(normal) * walk,
          }),
        ).toBe("sidewalk");
      }
      expect(
        junctions.some(({ point }) => Math.hypot(x - point.x, y - point.y) < 8),
      ).toBe(false);
      expect(
        HANOI_MAP.lots?.some(
          ({ entrance }) => Math.hypot(x - entrance.x, y - entrance.y) < 1.2,
        ),
      ).toBe(false);
      expect(
        edges.some(({ a, b, dx, dy, radius }) => {
          const reach = radius + 0.4;
          if (
            x < Math.min(a.x, b.x) - reach ||
            x > Math.max(a.x, b.x) + reach ||
            y < Math.min(a.y, b.y) - reach ||
            y > Math.max(a.y, b.y) + reach
          )
            return false;
          const t = Math.max(
            0,
            Math.min(
              1,
              ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1),
            ),
          );
          return Math.hypot(x - a.x - dx * t, y - a.y - dy * t) < reach;
        }),
      ).toBe(false);
    }
  }
});
