import { readFileSync } from "node:fs";
import { Mesh } from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { expect, it } from "vitest";
import { GAME_HALL_ASSETS } from "@avoria/assets-manifest";
import { INTERIORS } from "@avoria/game-config";

it.each(GAME_HALL_ASSETS.floors.map((url, index) => [url, index + 1] as const))(
  "keeps brass posts inside the compressed wooden handrail in %s",
  async (url, floor) => {
    const hall = INTERIORS.khu_tro_choi;
    if (hall?.kind !== "game_hall") throw new Error("Missing hall");
    const bytes = readFileSync(
      new URL("../../../apps/web/public" + url, import.meta.url),
    );
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    // Node only needs geometry and material names.
    loader.register((parser) => ({
      name: "skip-textures",
      beforeRoot: async () => {
        for (const material of parser.json.materials)
          delete material.pbrMetallicRoughness?.baseColorTexture;
      },
    }));
    const { scene } = await loader.parseAsync(
      Uint8Array.from(bytes).buffer,
      "",
    );
    const down = floor === hall.floors;
    const flight = hall.stairs[down ? floor - 2 : floor - 1]!;
    const center = flight.rail + (down ? -0.09 : 0.07);
    const wood: number[] = [],
      brass: number[] = [];
    scene.traverse((mesh) => {
      if (!(mesh instanceof Mesh) || Array.isArray(mesh.material)) return;
      const xs = mesh.material.name.includes("Gỗ nâu")
        ? wood
        : mesh.material.name.includes("Đồng xước")
          ? brass
          : null;
      if (!xs) return;
      const p = mesh.geometry.getAttribute("position");
      for (let i = 0; i < p.count; i++) {
        if (
          Math.abs(p.getZ(i) - flight.to) < 0.05 &&
          Math.abs(p.getX(i) - center) < 0.08 &&
          p.getY(i) > (down ? 0 : flight.rise) + 0.9
        )
          xs.push(p.getX(i));
      }
    });
    expect(brass.length).toBeGreaterThan(0);
    expect(Math.min(...brass) - Math.min(...wood)).toBeGreaterThan(0.01);
    expect(Math.max(...wood) - Math.max(...brass)).toBeGreaterThan(0.01);
  },
);
