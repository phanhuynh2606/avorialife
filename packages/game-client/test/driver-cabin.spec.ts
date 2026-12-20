import { readFileSync } from "node:fs";
import { it, expect } from "vitest";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { Box3, BoxGeometry, Group, InstancedMesh, Matrix4, MeshBasicMaterial, PerspectiveCamera, Scene, Vector3 } from "three/webgpu";
import { VEHICLES } from "@avoria/game-config";
import { vehicleDriverWheel, vehicleWindshield } from "../src/vehicles";
import { bodyPaint } from "../src/vehicles/DriverCabin";
import { advanceWiper } from "../src/vehicles/WindshieldRain";
import { createMirrorFilter, mirrorGeometry } from "../src/vehicles/RearMirrors";
import { NAV_TRAIL_NAME } from "../src/hanoi/nav-trail-lanes";

it("gương giữ lô cây có cây gần và trả đúng trạng thái cho camera chính", () => {
  const scene = new Scene();
  const trees = new Group();
  trees.name = "hanoi:street-trees:sau";
  trees.position.x = 205;
  const skyline = new Group();
  skyline.name = "hanoi-skyline";
  const near = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 2);
  const far = new InstancedMesh(near.geometry, near.material, 1);
  const hidden = new InstancedMesh(near.geometry, near.material, 1);
  hidden.visible = false;
  trees.add(near, far, hidden);
  scene.add(trees, skyline);
  scene.updateMatrixWorld();
  const away = new Matrix4().makeTranslation(0, 0, -100);
  far.setMatrixAt(0, away);
  near.setMatrixAt(0, away);
  near.setMatrixAt(1, new Matrix4().makeTranslation(0, 0, -10));
  const camera = new PerspectiveCamera(40, 2, 0.25, 34);
  camera.position.x = 205;
  const filter = createMirrorFilter(camera);
  filter.apply(scene);
  expect([near.visible, far.visible, skyline.visible]).toEqual([true, false, false]);
  filter.restore();
  expect([far.visible, skyline.visible, hidden.visible]).toEqual([true, true, false]);
  near.dispose();
  far.dispose();
  hidden.dispose();
  near.geometry.dispose();
  near.material.dispose();
});

it("gương không vẽ dải mũi tên chỉ đường và trả lại sau khi vẽ xong", () => {
  const scene = new Scene();
  const trail = new Group();
  trail.name = NAV_TRAIL_NAME;
  const arrows = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 2);
  const ring = new Group();
  ring.add(new InstancedMesh(arrows.geometry, arrows.material, 1));
  trail.add(arrows, ring);
  scene.add(trail);
  scene.updateMatrixWorld();
  const filter = createMirrorFilter(new PerspectiveCamera(40, 2, 0.25, 34));
  filter.apply(scene);
  expect([trail.visible, arrows.visible, ring.visible]).toEqual([false, true, true]);
  filter.restore();
  expect(trail.visible).toBe(true);
  arrows.dispose();
  arrows.geometry.dispose();
  arrows.material.dispose();
});

it("cần gạt hoàn thành lượt quét rồi đỗ khi tạnh", () => {
  let phase = advanceWiper(0, 0.1, true);
  expect(phase).toBeGreaterThan(0);
  expect(advanceWiper(phase, 0.1, false)).toBeGreaterThan(phase);
  for (let i = 0; i < 20; i++) phase = advanceWiper(phase, 0.1, false);
  expect(phase).toBe(0);
  expect(advanceWiper(phase, 0.1, false)).toBe(0);
});

it("ba gương lấy đúng dải ảnh sau xe và không lật ngược chiều cao", () => {
  for (const [kind, vehicle] of Object.entries(VEHICLES)) {
    if (vehicle.kind !== "car") continue;
    const geometry = mirrorGeometry({
      kind,
      eye: vehicleWindshield(kind)!,
      center: vehicleDriverWheel(kind)!.center,
      cabin: {
        family: kind === "classic" ? "classic" : "corsa",
        scale: [1, 1, 1],
      },
      lift: 0,
    })!;
    const uv = geometry.getAttribute("uv");
    const points = geometry.getAttribute("position");
    expect(uv.count, kind).toBe(72);
    expect(Array.from(uv.array).every((n) => n >= 0 && n <= 1)).toBe(true);
    for (const start of [0, 24, 48]) {
      expect(points.getY(start + 6)).toBeGreaterThan(points.getY(start + 18));
      expect(uv.getY(start + 6)).toBeLessThan(uv.getY(start + 18));
      expect(uv.getX(start)).toBeLessThan(uv.getX(start + 12));
    }
    expect(uv.getX(24)).toBeGreaterThan(0.5);
    expect(uv.getX(60)).toBeLessThan(0.5);
    geometry.dispose();
  }
});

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
