import { describe, expect, it } from "vitest";
import city from "../public/maps/hanoi-preview.json";
import { isPedestrianPath, roadWidth } from "../src/app/lab/hanoi/hanoi-roads";

describe("Hanoi road surfaces", () => {
  it("keeps the snapshot walking network out of the asphalt surface", () => {
    const paths = city.roads.filter((road) => isPedestrianPath(road.kind));
    expect(paths).toHaveLength(339);
    expect(paths.every((road) => roadWidth(road.kind) === 1.8)).toBe(true);
    expect(
      city.roads.filter((road) => !isPedestrianPath(road.kind)),
    ).toHaveLength(126);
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
