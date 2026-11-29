import { describe, expect, it } from "vitest";
import { HANOI_BASE_MAP } from "../src/hanoi-map";
import { buildRoadGraph } from "../src/hanoi-road-graph";
import { isPedestrianPath, roadWidth } from "../src/hanoi-roads";

describe("Ngõ và ngách", () => {
  it("giữ tên riêng và tối đa ba đoạn thẳng cho mỗi ngõ trong snapshot gốc", () => {
    const alleys = HANOI_BASE_MAP.roads.filter(({ kind }) => kind === "ngo" || kind === "ngach");
    const names = alleys.map(({ name }) => name?.trim());
    expect(alleys.length).toBeGreaterThan(0);
    expect(names.every(Boolean)).toBe(true);
    expect(new Set(names).size).toBe(alleys.length);
    expect(alleys.every(({ line }) => line.length >= 2 && line.length <= 4)).toBe(true);
  });

  it("có bề rộng riêng, đi bộ được nhưng xe không đi xuyên qua", () => {
    expect(roadWidth("ngo")).toBe(3);
    expect(roadWidth("ngach")).toBe(2);
    expect(isPedestrianPath("ngo") && isPedestrianPath("ngach")).toBe(true);
    const graph = buildRoadGraph([
      { id: 1, kind: "minor", line: [{ x: 0, y: 0 }, { x: 10, y: 0 }] },
      { id: 2, kind: "ngo", line: [{ x: 10, y: 0 }, { x: 20, y: 0 }] },
      { id: 3, kind: "minor", line: [{ x: 20, y: 0 }, { x: 30, y: 0 }] },
    ]);
    expect(graph.route({ x: 1, y: 0 }, { x: 29, y: 0 }).length).toBeGreaterThan(0);
    expect(graph.route({ x: 1, y: 0 }, { x: 29, y: 0 }, undefined, true)).toEqual([]);
  });
});
