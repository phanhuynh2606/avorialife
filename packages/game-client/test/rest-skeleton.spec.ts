import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { MALE_REF } from "../src/avatar/PresetAvatar";

const nodes = (file: string) => {
  const data = readFileSync(resolve(__dirname, "../../../apps/web/public", file.slice(1)));
  const json = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString()) as {
    nodes: { name: string; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; mesh?: number }[];
    buffers?: unknown[];
  };
  return { json, pose: json.nodes.map(({ name, children, translation, rotation, scale }) => ({ name, children, translation, rotation, scale })) };
};

it("xương tham chiếu giữ đúng tư thế nghỉ mà động tác được làm theo và không kéo theo lưới, ảnh", () => {
  const rest = nodes(MALE_REF);
  expect(rest.pose).toEqual(nodes("/models/characters/male_01.glb").pose);
  expect(rest.json.buffers).toBeUndefined();
  expect(rest.json.nodes.some((node) => node.mesh !== undefined)).toBe(false);
});
