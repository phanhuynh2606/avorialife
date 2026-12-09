import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

interface GlbDocument {
  accessors: { count: number }[];
  nodes: { name?: string; mesh?: number; skin?: number }[];
  skins: { joints: number[] }[];
  meshes: { primitives: { indices: number; targets?: unknown[] }[] }[];
  materials: { alphaMode?: string }[];
  images?: unknown[];
}

const MODELS = resolve(import.meta.dirname, "../../../apps/web/public/models");
const PRESETS = ["male_01", "male_02", "female_01", "female_02"] as const;

function readGlb(path: string): GlbDocument {
  const bytes = readFileSync(resolve(MODELS, path));
  expect(bytes.subarray(0, 4).toString()).toBe("glTF");
  return JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
}

function boneNames(doc: GlbDocument) {
  return doc.skins.flatMap((skin) => skin.joints.map((node) => doc.nodes[node]!.name!.replaceAll(":", "")));
}

describe("raincoat models", () => {
  const coats = readGlb("outfits/raincoats.glb");

  it("exports both skinned fits within the material and geometry budget", () => {
    const ride = coats.nodes.find((node) => node.name === "RaincoatRide")!;
    const walk = coats.nodes.find((node) => node.name === "RaincoatWalk")!;
    expect(ride.skin).toBeDefined();
    expect(walk.skin).toBeDefined();
    expect(coats.meshes[ride.mesh!]!.primitives[0]!.targets).toHaveLength(1);
    // Ngân sách theo từng bộ áo (áo + mũ trùm), khớp TRIANGLE_BUDGET trong scripts/build-raincoats.py.
    for (const fit of ["RaincoatRide", "RaincoatWalk"]) {
      const triangles = coats.nodes.filter((node) => node.name?.startsWith(fit) && node.mesh !== undefined)
        .flatMap((node) => coats.meshes[node.mesh!]!.primitives)
        .reduce((count, primitive) => count + coats.accessors[primitive.indices]!.count / 3, 0);
      expect(triangles).toBeGreaterThan(0);
      expect(triangles).toBeLessThanOrEqual(3_200);
    }
    expect(coats.materials).toHaveLength(1);
    expect(coats.images ?? []).toHaveLength(0);
  });

  it.each(PRESETS)("can bind all garment joints to %s", (preset) => {
    const body = new Set(boneNames(readGlb(`characters/${preset}.glb`)));
    expect(boneNames(coats).filter((bone) => !body.has(bone))).toEqual([]);
  });
});
