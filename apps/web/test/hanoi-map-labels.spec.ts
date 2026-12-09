import { describe, expect, it } from "vitest";
import {
  HANOI_GATES,
  HANOI_MAP,
  HANOI_OFFSET,
  WORLD_CONFIG,
  gateSpawn,
  toHanoiWorld,
  type HanoiMap,
} from "@avoria/game-config";
import { computeViewBox } from "../src/components/city-map-view";
import {
  planHanoiStreetLabels,
  prepareHanoiStreetLabels,
} from "../src/lib/hanoi-map-labels";

type Road = HanoiMap["roads"][number];
const VIEW = { left: -100, right: 500, top: -100, bottom: 500 };
const road = (
  id: number,
  line: Road["line"],
  kind = "residential",
  name = "Phố Hàng Trống",
): Road => ({ id, line, kind, name });

describe("Hanoi street labels", () => {
  it("keeps original label positions inside the zoom 4 view around Nhà Chung", () => {
    const at = toHanoiWorld(gateSpawn(HANOI_GATES[0]!));
    const view = computeViewBox(at.x, at.y, 4, 1.7);
    const bounds = {
      left: view.x - HANOI_OFFSET.x,
      right: view.x + view.vw - HANOI_OFFSET.x,
      top: view.y - HANOI_OFFSET.y,
      bottom: view.y + view.vh - HANOI_OFFSET.y,
    };
    const font = (7 * view.vw) / WORLD_CONFIG.width;
    const labels = planHanoiStreetLabels(
      prepareHanoiStreetLabels(HANOI_MAP.roads, font),
      bounds,
    );
    const original = planHanoiStreetLabels(
      HANOI_MAP.roads
        .flatMap((segment) => prepareHanoiStreetLabels([segment], font))
        .sort(
          (a, b) => Number(a.alley) - Number(b.alley) || b.length - a.length,
        ),
      bounds,
    ).find((label) => label.name === "Nhà Chung");
    expect(original).toBeDefined();
    expect(labels.find((label) => label.name === "Nhà Chung")).toMatchObject({
      x: original!.x,
      y: original!.y,
      path: original!.path,
    });
    expect(labels.map((label) => label.name)).toEqual(
      expect.arrayContaining([
        "Hàng Trống",
        "Quang Trung",
        "Tràng Thi",
        "Lê Thái Tổ",
        "Nhà Chung",
      ]),
    );
  });

  it("uses an original segment when the merged midpoint is outside the view", () => {
    const candidates = prepareHanoiStreetLabels(
      [
        road(1, [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
        ]),
        road(2, [
          { x: 100, y: 0 },
          { x: 1000, y: 0 },
        ]),
      ],
      6,
    );
    expect(candidates).toHaveLength(1);
    expect(
      planHanoiStreetLabels(candidates, {
        left: -10,
        right: 110,
        top: -10,
        bottom: 10,
      }),
    ).toMatchObject([{ name: "Hàng Trống", path: "M 0,0 L 100,0" }]);
  });

  it("uses a merged label when original segments are too short and keeps one nearby name", () => {
    const candidates = prepareHanoiStreetLabels(
      [
        road(1, [
          { x: 0, y: 0 },
          { x: 20, y: 0 },
        ]),
        road(2, [
          { x: 20, y: 0 },
          { x: 40, y: 0 },
        ]),
        road(3, [
          { x: 40, y: 0 },
          { x: 60, y: 0 },
        ]),
        road(4, [
          { x: 80, y: 0 },
          { x: 160, y: 0 },
        ]),
      ],
      6,
    );
    expect(planHanoiStreetLabels(candidates, VIEW)).toHaveLength(1);
  });

  it("keeps ordinary paths ahead of alleys and orders road classes before length", () => {
    const kinds = [
      "ngach",
      "ngo",
      "service",
      "footway",
      "minor",
      "residential",
      "tertiary",
      "secondary",
      "primary",
    ];
    const candidates = prepareHanoiStreetLabels(
      kinds.map((kind, i) =>
        road(
          i,
          [
            { x: 0, y: i * 20 },
            { x: 300 - i * 20, y: i * 20 },
          ],
          kind,
          kind,
        ),
      ),
      6,
    );
    expect(candidates.map((c) => c.name)).toEqual([
      "primary",
      "secondary",
      "tertiary",
      "minor",
      "residential",
      "service",
      "footway",
      "ngach",
      "ngo",
    ]);
  });

  it("joins three short segments despite shuffled order and reversed endpoints without mutating roads", () => {
    const roads = [
      road(1, [
        { x: 20, y: 0 },
        { x: 40, y: 0 },
      ]),
      road(2, [
        { x: 60, y: 0 },
        { x: 40.2, y: 0 },
      ]),
      road(3, [
        { x: 20, y: 0 },
        { x: 0, y: 0 },
      ]),
    ];
    const original = structuredClone(roads);
    expect(roads.flatMap((r) => prepareHanoiStreetLabels([r], 6))).toEqual([]);
    expect(prepareHanoiStreetLabels(roads, 6)).toMatchObject([
      { name: "Hàng Trống", path: "M 0,0 L 20,0 L 40,0 L 60,0" },
    ]);
    expect(roads).toEqual(original);
  });

  it.each([0.49, 0.5])(
    "only joins endpoints less than 0.5 m apart: %s",
    (gap) => {
      const labels = prepareHanoiStreetLabels(
        [
          road(1, [
            { x: 0, y: 0 },
            { x: 100, y: 0 },
          ]),
          road(2, [
            { x: 100 + gap, y: 0 },
            { x: 200, y: 0 },
          ]),
        ],
        6,
      );
      expect(labels).toHaveLength(gap < 0.5 ? 1 : 2);
    },
  );

  it.each([60, 61, 90])("only joins turns up to 60 degrees: %s", (angle) => {
    const radians = (angle * Math.PI) / 180;
    const labels = prepareHanoiStreetLabels(
      [
        road(1, [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
        ]),
        road(2, [
          { x: 100, y: 0 },
          { x: 100 + 100 * Math.cos(radians), y: 100 * Math.sin(radians) },
        ]),
      ],
      6,
    );
    expect(labels).toHaveLength(angle <= 60 ? 1 : 2);
  });

  it("keeps a shorter primary label over an overlapping residential label", () => {
    const candidates = prepareHanoiStreetLabels(
      [
        road(
          1,
          [
            { x: 0, y: 0 },
            { x: 180, y: 0 },
          ],
          "residential",
          "Đường dân cư",
        ),
        road(
          2,
          [
            { x: 40, y: 1 },
            { x: 140, y: 1 },
          ],
          "primary",
          "Đường chính",
        ),
      ],
      6,
    );
    expect(planHanoiStreetLabels(candidates, VIEW)).toMatchObject([{ id: 2 }]);
  });

  it("keeps separate names and ranks a merged street by its highest road kind", () => {
    const candidates = prepareHanoiStreetLabels(
      [
        road(
          1,
          [
            { x: 0, y: 0 },
            { x: 100, y: 0 },
          ],
          "service",
        ),
        road(
          2,
          [
            { x: 100, y: 0 },
            { x: 200, y: 0 },
          ],
          "primary",
        ),
        road(
          3,
          [
            { x: 200, y: 0 },
            { x: 400, y: 0 },
          ],
          "secondary",
          "Phố Khác",
        ),
      ],
      6,
    );
    expect(candidates.map((c) => c.name)).toEqual(["Hàng Trống", "Khác"]);
  });

  it.each([2, 4, 5.5, 8, 14])(
    "keeps real map label bounds apart at zoom %s",
    (zoom) => {
      const width = 1600 / zoom;
      const candidates = prepareHanoiStreetLabels(HANOI_MAP.roads, 7 / zoom);
      const labels = planHanoiStreetLabels(candidates, {
        left: 0,
        right: width,
        top: 0,
        bottom: width,
      });
      expect(labels.length).toBeGreaterThan(0);
      for (const [i, a] of labels.entries()) {
        for (const b of labels.slice(i + 1)) {
          expect(
            a.left < b.right &&
              a.right > b.left &&
              a.top < b.bottom &&
              a.bottom > b.top,
          ).toBe(false);
        }
      }
    },
  );
});
