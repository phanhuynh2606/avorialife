import { expect, it } from "vitest";
import type { Node } from "three/webgpu";
import { asphaltNodes } from "../src/hanoi/HanoiGeometry";

it("switches both asphalt outputs with one uniform and keeps their shader keys", () => {
  const road = asphaltNodes();
  const outputs = [road.colorNode, road.roughnessNode];
  const keys = outputs.map((node) => node.getCacheKey(true));
  for (const output of outputs) {
    const inputs = new Set<Node>();
    output.traverse((node) => inputs.add(node));
    expect(inputs.has(road.rain)).toBe(true);
  }
  road.rain.value = 1;
  expect(outputs.map((node) => node.getCacheKey(true))).toEqual(keys);
});
