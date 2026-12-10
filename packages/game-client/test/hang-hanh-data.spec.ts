import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { BufferGeometry } from "three/webgpu";
import { buildCompactLayout } from "@avoria/game-config";
import { packGeometry } from "../src/geometry-transfer";
import { buildHangHanhBuildings } from "../src/hanoi/hang-hanh/buildings";
import { buildHangHanhEnvironment } from "../src/hanoi/hang-hanh/environment";
import {
  buildHangHanhData,
  hangHanhBuffers,
  restoreHangHanhData,
} from "../src/hanoi/hang-hanh/scene-data";
import {
  createAsphaltTexture,
  createLimewashTexture,
  createSidewalkTexture,
} from "../src/hanoi/hang-hanh/textures";

const hash = (data: Uint8Array) =>
  createHash("sha256").update(data).digest("hex");

it("transfers the authored district geometry and pixels without changing them", () => {
  const packet = buildHangHanhData();
  const { openings, ...buildings } =
    buildHangHanhBuildings(buildCompactLayout());
  const { treeGroups, propPlacements, thapRuaPos, ...environment } =
    buildHangHanhEnvironment(openings);
  for (const [key, geometry] of Object.entries(buildings)) {
    expect(packet.buildings[key as keyof typeof buildings]).toEqual(
      packGeometry(geometry),
    );
  }
  for (const [key, geometry] of Object.entries(environment)) {
    expect(packet.environment[key as keyof typeof environment]).toEqual(
      packGeometry(geometry),
    );
  }
  expect(packet.treeGroups).toEqual(treeGroups);
  expect(packet.propPlacements).toEqual(propPlacements);
  expect(packet.thapRuaPos).toEqual(thapRuaPos);
  for (const [key, create] of Object.entries({
    lime: createLimewashTexture,
    asphalt: createAsphaltTexture,
    sidewalk: createSidewalkTexture,
  })) {
    const original = create();
    expect(hash(packet.pixels[key as keyof typeof packet.pixels])).toBe(
      hash(original.image.data as Uint8Array),
    );
    const restored = create(packet.pixels[key as keyof typeof packet.pixels]);
    expect(restored.colorSpace).toBe(original.colorSpace);
    expect(restored.wrapS).toBe(original.wrapS);
    expect(restored.minFilter).toBe(original.minFilter);
    original.dispose();
    restored.dispose();
  }
  const buffers = hangHanhBuffers(packet);
  expect(
    buffers.reduce((bytes, buffer) => bytes + buffer.byteLength, 0),
  ).toBeLessThan(24 * 1024 * 1024);
  const clone = structuredClone(packet, { transfer: buffers });
  expect(packet.pixels.lime.byteLength).toBe(0);
  const restored = restoreHangHanhData(clone);
  expect(restored.buildings.walls.attributes.position!.count).toBeGreaterThan(
    0,
  );
  Object.values(restored.buildings).forEach((geometry) => geometry.dispose());
  Object.values(restored.env).forEach((value) => {
    if (value instanceof BufferGeometry) value.dispose();
  });
}, 30000);
