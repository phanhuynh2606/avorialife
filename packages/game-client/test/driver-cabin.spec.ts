import { readFileSync } from "node:fs";
import { it, expect } from "vitest";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { Box3, Vector3 } from "three/webgpu";

import { vehicleDriverWheel } from "../src/vehicles";

it("Corsa giữ tâm vành tại gốc để đặt độc lập với tỉ lệ taplô", async () => {
  const bytes = readFileSync(
    new URL(
      "../../../apps/web/public/models/vehicles/corsa-cabin.glb",
      import.meta.url,
    ),
  );
  expect(bytes.length).toBeLessThanOrEqual(300_000);
  const { scene } = await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(Uint8Array.from(bytes).buffer, "");
  expect(scene.children.map((node) => node.name).sort()).toEqual([
    "interior",
    "paint",
    "steering_wheel",
  ]);
  // Trần, hai gương và mũi xe phải còn đủ sau khi nén.
  const frame = new Box3().setFromObject(scene.getObjectByName("interior")!);
  expect(frame.max.y).toBeGreaterThan(0.5);
  expect(frame.max.x - frame.min.x).toBeGreaterThan(2.1);
  const paint = new Box3().setFromObject(scene.getObjectByName("paint")!);
  expect(paint.min.z).toBeLessThan(-1.9);
  const wheel = scene.getObjectByName("steering_wheel")!;
  const bounds = new Box3().setFromObject(wheel);
  expect(bounds.min.x).toBeCloseTo(-0.193, 2);
  expect(bounds.max.x).toBeCloseTo(0.193, 2);
  wheel.rotation.z = 0.82;
  expect(wheel.getWorldPosition(new Vector3()).length()).toBeLessThan(0.001);
});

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
