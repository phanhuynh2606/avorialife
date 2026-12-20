import { expect, it } from "vitest";
import { Color, Fog, NodeFrame, Scene, UniformNode, type Node } from "three/webgpu";
import { asphaltNodes } from "../src/hanoi/HanoiGeometry";

it("switches all asphalt outputs with one uniform and keeps their shader keys", () => {
  const road = asphaltNodes();
  const outputs = [road.colorNode, road.roughnessNode, road.emissiveNode];
  const keys = outputs.map((node) => node.getCacheKey(true));
  for (const output of outputs) {
    const inputs = new Set<Node>();
    output.traverse((node) => inputs.add(node));
    expect(inputs.has(road.rain)).toBe(true);
  }
  road.rain.value = 1;
  road.night.value = 1;
  expect(outputs.map((node) => node.getCacheKey(true))).toEqual(keys);
});

it("updates the puddle tint from the current fog without rebuilding the graph", () => {
  const { colorNode } = asphaltNodes();
  const frame = new NodeFrame();
  const scene = new Scene();
  frame.scene = scene;
  const fog = new Fog(0xd8ecf7);
  scene.fog = fog;
  const samples: number[] = [];
  colorNode.traverse((node) => {
    if (node instanceof UniformNode && node.value instanceof Color) {
      node.update(frame);
      samples.push(node.value.getHex());
      fog.color.set(0x141c2c);
      node.update(frame);
      samples.push(node.value.getHex());
    }
  });
  expect(samples).toEqual([0xd8ecf7, 0x141c2c]);
});
