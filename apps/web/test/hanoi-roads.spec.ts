import { describe, expect, it } from "vitest";
import cityJson from "../public/maps/hanoi-preview.json";
import type { HanoiMap } from "@avoria/game-config";

// JSON bản đồ quá lớn nên TS không suy nổi kiểu phần tử (thành any): gán kiểu rõ
const city = cityJson as unknown as HanoiMap;
import { isPedestrianPath, roadWidth } from "../src/app/lab/hanoi/hanoi-roads";

describe("Hanoi road surfaces", () => {
  it("keeps the snapshot walking network out of the asphalt surface", () => {
    // số đoạn đổi theo mỗi lần import OSM: chỉ kiểm cả hai loại đều có và lối đi bộ luôn rộng 1,8 m
    const paths = city.roads.filter((road) => isPedestrianPath(road.kind));
    expect(paths.length).toBeGreaterThan(100);
    expect(paths.some(({ kind }) => kind === "ngo")).toBe(true);
    expect(paths.some(({ kind }) => kind === "ngach")).toBe(true);
    for (const { kind } of paths) {
      expect(roadWidth(kind)).toBe(kind === "ngo" ? 3 : kind === "ngach" ? 2 : 1.8);
    }
    expect(
      city.roads.filter((road) => !isPedestrianPath(road.kind)).length,
    ).toBeGreaterThan(50);
  });

  it.each(["footway", "steps", "cycleway"])(
    "recognizes imported %s paths",
    (kind) => {
      expect(isPedestrianPath(kind)).toBe(true);
    },
  );

  it.each(["secondary", "tertiary", "minor", "service"])(
    "keeps %s as a vehicle road",
    (kind) => {
      expect(isPedestrianPath(kind)).toBe(false);
      expect(roadWidth(kind)).toBeGreaterThan(1.8);
    },
  );
});
