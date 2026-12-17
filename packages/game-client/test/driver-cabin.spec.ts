import { readFileSync } from "node:fs";
import { it, expect } from "vitest";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { Box3, Vector3 } from "three/webgpu";
import { bodyPaint } from "../src/vehicles/DriverCabin";

it.each([
  ["muscle", "#387c71"],
  ["supercar_ev", "#c64016"],
])("%s lấy sơn cabin từ màu đỉnh thân xe đã nén", async (name, expected) => {
  const bytes = readFileSync(
    new URL(
      `../../../apps/web/public/models/vehicles/${name}.glb`,
      import.meta.url,
    ),
  );
  const { scene } = await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(Uint8Array.from(bytes).buffer, "");
  expect(bodyPaint(scene)).toBe(expected);
});

it.each(["corsa", "falco", "strale", "classic"])(
  "%s giữ vùng đổi màu và tâm vành tại gốc để scale độc lập với taplô",
  async (name) => {
    const bytes = readFileSync(
      new URL(
        `../../../apps/web/public/models/vehicles/${name}-cabin.glb`,
        import.meta.url,
      ),
    );
    expect(bytes.length).toBeLessThanOrEqual(
      name === "classic" ? 250_000 : 300_000,
    );
    const { scene } = await new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .parseAsync(Uint8Array.from(bytes).buffer, "");
    expect(scene.children.map((node) => node.name).sort()).toEqual([
      ...(name === "classic"
        ? ["bakelite", "carpet", "ivory"]
        : [
            ...(name === "corsa" ? [] : ["exterior", "exterior_paint"]),
            "interior",
          ]),
      "leather",
      ...(name === "classic" ? ["nickel"] : []),
      "paint",
      "steering_wheel",
      "stitch",
      "trim",
      ...(name === "classic" ? ["walnut"] : []),
    ]);
    for (const node of scene.children) expect(node.children).toHaveLength(1);
    const wheel = scene.getObjectByName("steering_wheel")!;
    const bounds = new Box3().setFromObject(wheel);
    expect(bounds.min.x).toBeLessThan(-0.15);
    expect(bounds.max.x).toBeGreaterThan(0.15);
    if (name === "classic") {
      expect(bounds.max.x).toBeCloseTo(0.207, 3);
      expect(new Box3().setFromObject(scene).max.y).toBeCloseTo(0.352, 3);
    }
    wheel.rotation.z = 0.82;
    expect(wheel.getWorldPosition(new Vector3()).length()).toBeLessThan(0.001);
    if (name === "corsa") {
      expect(bounds.min.x).toBeCloseTo(-0.193, 2);
      expect(bounds.max.x).toBeCloseTo(0.193, 2);
      const frame = new Box3().setFromObject(
        scene.getObjectByName("interior")!,
      );
      expect(frame.max.y).toBeGreaterThan(0.5);
      expect(frame.max.x - frame.min.x).toBeLessThan(2.1);
      const paint = new Box3().setFromObject(scene.getObjectByName("paint")!);
      expect(paint.min.z).toBeGreaterThan(-1);
    }
  },
);
