import { readFileSync } from "node:fs";
import { it, expect } from "vitest";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { Vector3 } from "three/webgpu";

import { vehicleDriverWheel } from "../src/vehicles";

it.each([
  ["falco", "supercar_ev"],
  ["strale", "muscle"],
])(
  "giữ trục vô-lăng %s sau khi nén và xoay cabin sang +Z",
  async (name, code) => {
    const bytes = readFileSync(
      new URL(
        `../../../apps/web/public/models/vehicles/${name}-cabin.glb`,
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
    expect(
      pivot.distanceTo(new Vector3(...vehicleDriverWheel(code)!.center)),
    ).toBeLessThan(0.001);
  },
);
