import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { useGLTF } from "@react-three/drei";
import { SkinnedMesh, type Group } from "three/webgpu";
import { describe, expect, it, vi } from "vitest";
import { Raincoat } from "../src/raincoat";
import { loadGaitGlb, MODELS as CHARACTERS } from "./gait-mesh";

let scene: Group;
let frame: () => void;
vi.mock("@react-three/fiber", () => ({
  useFrame: (callback: () => void) => {
    frame = callback;
  },
}));
vi.mock("@react-three/drei", () => ({ useGLTF: vi.fn(() => ({ scene })) }));
vi.mock("react", () => ({
  useMemo: (create: () => unknown) => create(),
  useEffect: () => {},
}));

interface GlbDocument {
  accessors: { count: number }[];
  nodes: { name?: string; mesh?: number; skin?: number }[];
  skins: { joints: number[] }[];
  meshes: { primitives: { indices: number; targets?: unknown[] }[] }[];
  materials: { alphaMode?: string }[];
  images?: unknown[];
}

const MODELS = resolve(import.meta.dirname, "../../../apps/web/public/models");
const PRESETS = [
  "characters/wardrobe/nam/base",
  "characters/wardrobe/nu/base",
  "characters/male_01",
  "characters/male_02",
  "characters/female_01",
  "characters/female_02",
  "outfits/male_01_aodai",
  "outfits/female_01_aodai",
];

function readGlb(path: string): GlbDocument {
  const bytes = readFileSync(resolve(MODELS, path));
  expect(bytes.subarray(0, 4).toString()).toBe("glTF");
  return JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
}

function boneNames(doc: GlbDocument) {
  return doc.skins.flatMap((skin) =>
    skin.joints.map((node) => doc.nodes[node]!.name!.replaceAll(":", "")),
  );
}

describe("raincoat models", () => {
  const bytes = readFileSync(resolve(MODELS, "outfits/raincoats.glb"));
  const coats = readGlb("outfits/raincoats.glb");

  it.each(["", "Nu"])(
    "exports both skinned fits within budget for %s",
    (suffix) => {
      expect(bytes.length).toBeLessThan(250_000);
      const hood = coats.nodes.find(
        (node) => node.name === "RaincoatHood" + suffix,
      )!;
      expect(hood.skin).toBeDefined();
      const ride = coats.nodes.find(
        (node) => node.name === "RaincoatRide" + suffix,
      )!;
      const walk = coats.nodes.find(
        (node) => node.name === "RaincoatWalk" + suffix,
      )!;
      expect(ride.skin).toBeDefined();
      expect(walk.skin).toBeDefined();
      expect(coats.meshes[walk.mesh!]!.primitives[0]!.targets).toHaveLength(2);
      // Ngân sách theo từng bộ áo (áo + mũ trùm).
      for (const fit of [ride, walk]) {
        const triangles = [fit, hood]
          .flatMap((node) => coats.meshes[node.mesh!]!.primitives)
          .reduce(
            (count, primitive) =>
              count + coats.accessors[primitive.indices]!.count / 3,
            0,
          );
        expect(triangles).toBeGreaterThan(0);
        expect(triangles).toBeLessThan(6_000);
      }
      expect(coats.materials).toHaveLength(1);
      expect(coats.materials[0]!.alphaMode ?? "OPAQUE").toBe("OPAQUE");
      expect(coats.images ?? []).toHaveLength(0);
    },
  );

  it.each(PRESETS)("can bind all garment joints to %s", (preset) => {
    const body = new Set(boneNames(readGlb(`${preset}.glb`)));
    expect(boneNames(coats).filter((bone) => !body.has(bone))).toEqual([]);
  });

  it("mounts the hood on live bones and keeps the garment bind pose", async () => {
    const { scene: avatar } = await loadGaitGlb(
      new URL("female_02.glb", CHARACTERS),
    );
    scene = (await loadGaitGlb(new URL("../outfits/raincoats.glb", CHARACTERS)))
      .scene;
    const walk = Raincoat({ avatar, fit: "walk" });
    const version = createHash("sha256")
      .update(bytes)
      .digest("hex")
      .slice(0, 8);
    expect(useGLTF).toHaveBeenCalledWith(
      `/models/outfits/raincoats.glb?v=${version}`,
    );
    expect(walk.map((part) => part.key)).toEqual([
      "RaincoatWalk",
      "RaincoatHood",
    ]);
    for (const part of walk) {
      const mesh = part.props.object;
      const source = scene.getObjectByName(mesh.name);
      if (!(source instanceof SkinnedMesh)) throw new Error(mesh.name);
      expect(mesh.skeleton.boneInverses).toEqual(source.skeleton.boneInverses);
      for (const bone of source.skeleton.bones) {
        expect(mesh.skeleton.getBoneByName(bone.name)).toBe(
          avatar.getObjectByName(bone.name),
        );
      }
    }
    const bike = Raincoat({ avatar, fit: "bicycle" });
    const moto = Raincoat({ avatar, fit: "motorbike", helmet: true });
    expect(bike.map((part) => part.key)).toEqual([
      "RaincoatRide",
      "RaincoatHood",
    ]);
    expect(moto.map((part) => part.key)).toEqual(["RaincoatRide"]);
    const female = (
      await loadGaitGlb(new URL("wardrobe/nu/base.glb", CHARACTERS))
    ).scene;
    const dressed = Raincoat({ avatar: female, fit: "walk" });
    expect(dressed.map((part) => part.key)).toEqual([
      "RaincoatWalkNu",
      "RaincoatHoodNu",
    ]);
    frame();
    const weights = dressed[0]!.props.object.morphTargetInfluences;
    expect(weights).toHaveLength(2);
    expect(weights[0]).toBeLessThan(0.5);
    const knee = female.getObjectByName("mixamorigLeftLeg")!;
    knee.position.copy(
      knee.parent!.worldToLocal(
        knee.getWorldPosition(knee.position.clone()).addScalar(0.45),
      ),
    );
    frame();
    expect(weights[0]).toBeGreaterThan(0.5);
  });
});
