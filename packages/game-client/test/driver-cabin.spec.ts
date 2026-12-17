import { readFileSync } from "node:fs";
import { it, expect } from "vitest";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { Vector3 } from "three/webgpu";

it("giữ trục vô-lăng Falco sau khi nén và xoay cabin sang +Z", async () => {
  const bytes = readFileSync(
    new URL(
      "../../../apps/web/public/models/vehicles/falco-cabin.glb",
      import.meta.url,
    ),
  );
  const { scene } = await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(Uint8Array.from(bytes).buffer, "");
  scene.rotation.y = Math.PI;
  const wheel = scene.getObjectByName("steering_wheel")!;
  wheel.rotation.z = 0.82;
  const pivot = wheel.getWorldPosition(new Vector3());
  expect(pivot.distanceTo(new Vector3(0.345, 0.805, 0.296))).toBeLessThan(
    0.001,
  );
});
