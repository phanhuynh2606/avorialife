import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { INTERIORS, POI_SERVICE } from "@avoria/game-config";
import { arrangeShopFurniture } from "../src/interior/ShopFurniture";

it.each([POI_SERVICE.SALON, POI_SERVICE.VET, POI_SERVICE.TAILOR])(
  "loads single-mesh props within the %s room budget",
  (service) => {
    const room = Object.values(INTERIORS).find(
      (d) => d.kind === "npc_shop" && d.service === service,
    );
    if (room?.kind !== "npc_shop") throw new Error("Missing shop");
    const batches = arrangeShopFurniture(room, false);
    let triangles = 0;
    let bytes = 0;
    for (const [name, poses] of batches) {
      const url = new URL(
        `../../../apps/web/public/models/props/tiem/${name}.glb`,
        import.meta.url,
      );
      const data = readFileSync(url);
      const gltf = JSON.parse(
        data.toString("utf8", 20, 20 + data.readUInt32LE(12)),
      );
      expect(gltf.extensionsUsed).toContain("EXT_meshopt_compression");
      expect(gltf.nodes).toHaveLength(1);
      expect(gltf.meshes[0].primitives).toHaveLength(1);
      const primitive = gltf.meshes[0].primitives[0];
      expect(primitive.attributes.COLOR_0).toBeDefined();
      triangles += (poses.length * gltf.accessors[primitive.indices].count) / 3;
      bytes += data.length;
      expect(poses.every((pose) => pose.elements.every(Number.isFinite))).toBe(
        true,
      );
    }
    expect(bytes).toBeLessThanOrEqual(2_500_000);
    expect(triangles).toBeLessThanOrEqual(150_000);
    expect(batches.length).toBeLessThanOrEqual(60);
    expect(arrangeShopFurniture(room, true).length).toBeLessThan(
      batches.length,
    );
  },
);
