import { buildCompactLayout } from "@avoria/game-config/hang-hanh";
import type { BufferGeometry } from "three/webgpu";
import {
  geometryArrays,
  packGeometry,
  restoreGeometry,
  type GeometryData,
} from "../../geometry-transfer";
import { buildHangHanhBuildings } from "./buildings";
import { buildHangHanhEnvironment } from "./environment";
import {
  createAsphaltTexture,
  createLimewashTexture,
  createSidewalkTexture,
} from "./textures";

function pack<T extends Record<string, BufferGeometry>>(parts: T) {
  return Object.fromEntries(
    Object.entries(parts).map(([key, geometry]) => [
      key,
      packGeometry(geometry),
    ]),
  ) as { [K in keyof T]: GeometryData };
}

function restore<T extends Record<string, GeometryData>>(parts: T) {
  return Object.fromEntries(
    Object.entries(parts).map(([key, geometry]) => [
      key,
      restoreGeometry(geometry),
    ]),
  ) as { [K in keyof T]: BufferGeometry };
}

/** Same authored geometry and pixels, built without a DOM or GPU. */
export function buildHangHanhData() {
  const { openings, ...buildings } =
    buildHangHanhBuildings(buildCompactLayout());
  const { treeGroups, propPlacements, thapRuaPos, ...environment } =
    buildHangHanhEnvironment(openings);
  const pixelData = (texture: ReturnType<typeof createLimewashTexture>) => {
    const source = texture.image.data;
    if (!source) throw new Error("Hang Hanh surface has no pixel data");
    const pixels = new Uint8Array(
      source.buffer,
      source.byteOffset,
      source.byteLength,
    );
    texture.dispose();
    return pixels;
  };
  return {
    buildings: pack(buildings),
    environment: pack(environment),
    treeGroups,
    propPlacements,
    thapRuaPos,
    pixels: {
      lime: pixelData(createLimewashTexture()),
      asphalt: pixelData(createAsphaltTexture()),
      sidewalk: pixelData(createSidewalkTexture()),
    },
  };
}

export type HangHanhData = ReturnType<typeof buildHangHanhData>;

export function hangHanhBuffers(data: HangHanhData) {
  return [
    ...new Set([
      ...Object.values(data.buildings)
        .flatMap(geometryArrays)
        .map(({ array }) => array.buffer as ArrayBuffer),
      ...Object.values(data.environment)
        .flatMap(geometryArrays)
        .map(({ array }) => array.buffer as ArrayBuffer),
      ...Object.values(data.pixels).map(
        (pixels) => pixels.buffer as ArrayBuffer,
      ),
    ]),
  ];
}

export function restoreHangHanhData(data: HangHanhData) {
  return {
    buildings: restore(data.buildings),
    env: {
      ...restore(data.environment),
      treeGroups: data.treeGroups,
      propPlacements: data.propPlacements,
      thapRuaPos: data.thapRuaPos,
    },
  };
}
