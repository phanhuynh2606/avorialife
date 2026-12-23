import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { Box3, Mesh, Texture } from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { DECOR_CONFIG, decorPlaceError, decorRect, PLAYER_HEIGHT } from "@avoria/game-config";
import { FARM, potLine } from "../src/farm/layout";

it("đồ vườn khớp ô, ngân sách và không chiếm bậc thềm nhà", async () => {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    // Node không giải mã được ảnh WebP; bài này chỉ đo lưới.
    .register(() => ({ name: "EXT_texture_webp", loadTexture: async () => new Texture() }));
  const root = new URL("../../../apps/web/public/", import.meta.url);
  let total = 0;
  for (const [code, item] of Object.entries(DECOR_CONFIG.items)) {
    const bytes = readFileSync(new URL(`models/decor/${code}.glb`, root));
    total += bytes.length;
    const icon = readFileSync(new URL(`icons/decor/${code}.webp`, root));
    expect(icon.toString("ascii", 8, 12), code).toBe("WEBP");
    const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, "");
    const { min, max } = new Box3().setFromObject(scene);
    expect(min.y, code).toBeCloseTo(0, 3);
    expect(Math.max(-min.x, max.x), code).toBeLessThanOrEqual(item.w / 2);
    expect(Math.max(-min.z, max.z), code).toBeLessThanOrEqual(item.d / 2);
    if (max.y < PLAYER_HEIGHT) expect(Math.min(item.w, item.d), code).toBe(1);
    let triangles = 0;
    const materials = new Set();
    scene.traverse((mesh) => {
      if (!(mesh instanceof Mesh)) return;
      materials.add(mesh.material);
      triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
    });
    expect(triangles, code).toBeGreaterThan(0);
    expect(triangles, code).toBeLessThanOrEqual(6000);
    expect(bytes.length, code).toBeLessThanOrEqual(150_000);
    expect(materials.size, code).toBe(1);
    for (const level of [1, 2, 3]) {
      const rect = decorRect(item, FARM.house[0], Math.floor(potLine(level)), 0);
      expect(decorPlaceError(rect, []), code).not.toBeNull();
    }
  }
  expect(total).toBeLessThan(3_100_000);
});
