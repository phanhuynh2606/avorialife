import { expect, it } from "vitest";
import * as THREE from "three/webgpu";
import {
  createAmbientFleet,
  createAmbientVehicleMesh,
  disposeAmbientFleet,
} from "../src/hanoi/ambient-vehicles";

function scene(wheels = false) {
  const scene = new THREE.Group();
  const map = new THREE.Texture();
  for (const name of wheels
    ? ["body", "wheel_front", "wheel_rear"]
    : ["Texture", "Glass", "Bright"]) {
    const material = new THREE.MeshStandardMaterial({ map, name });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), material);
    mesh.name = name;
    mesh.position.set(0, 0.2, name === "wheel_front" ? 0.5 : -0.5);
    scene.add(mesh);
  }
  return scene;
}

it("gộp body, kính và đèn vào một instanced draw; giữ material/geometry cache gốc", () => {
  const model = scene();
  const original = model.children[0];
  const batch = createAmbientVehicleMesh(model, 13);
  expect(batch.mesh.isInstancedMesh).toBe(true);
  expect(batch.geometry.groups).toHaveLength(0);
  expect(batch.geometry.index!.count / 3).toBe(36);
  expect(batch.geometry.getAttribute("ambientSurface").getY(48)).toBeCloseTo(
    1.8,
  );
  expect(batch.material.emissiveNode).toBeTruthy();
  expect(batch.mesh.count).toBe(0);
  expect(batch.capacity).toBe(13);
  expect(original?.position.y).toBe(0.2);
  disposeAmbientFleet([batch]);
});

it("quay bánh quanh tâm world đã bake, thêm người lái vào cùng geometry", () => {
  const model = scene(true);
  const batch = createAmbientVehicleMesh(model, 22);
  expect(batch.geometry.index!.count / 3).toBeGreaterThan(36);
  const joints = batch.geometry.getAttribute("ambientJoint");
  expect(joints.getX(24)).toBeCloseTo(0.2);
  expect(joints.getY(24)).toBeCloseTo(0.5);
  expect(joints.getZ(24)).toBeCloseTo(1 / 0.271);
  expect(joints.getZ(0)).toBe(0);
  const positions = batch.geometry.getAttribute("position");
  const hips = Math.min(
    ...Array.from({ length: 24 }, (_, i) => positions.getY(72 + i)),
  );
  expect(hips).toBeCloseTo(0.84, 2);
  expect(batch.material.positionNode).toBeTruthy();
  disposeAmbientFleet([batch]);
});

it("giữ fallback cho mẫu tải lỗi và cùng capacity khi chưa có GLB", () => {
  const fallback = createAmbientFleet("car", 7);
  expect(fallback).toHaveLength(1);
  expect(fallback[0]?.capacity).toBe(7);
  const failed = createAmbientFleet("car", 7, [undefined, undefined]);
  expect(failed).toHaveLength(1);
  const partial = createAmbientFleet("car", 7, [scene(), undefined]);
  expect(partial.map((batch) => batch.textured)).toEqual([true, false]);
  disposeAmbientFleet(fallback);
  disposeAmbientFleet(failed);
  disposeAmbientFleet(partial);
});

it("nhận material unlit của bicycle thay vì bỏ qua toàn bộ xe", () => {
  const model = scene(true);
  for (const object of model.children) {
    if (!(object instanceof THREE.Mesh)) continue;
    object.material = new THREE.MeshBasicMaterial({ map: new THREE.Texture() });
  }
  const map = new THREE.Texture();
  for (const object of model.children)
    if (object instanceof THREE.Mesh) object.material.map = map;
  const batch = createAmbientVehicleMesh(model, 12);
  expect(batch.geometry.index!.count / 3).toBeGreaterThan(36);
  disposeAmbientFleet([batch]);
});

it("chuyển quantized attributes sang float trước khi bake transform để tránh tràn Int16", () => {
  const model = scene();
  const mesh = model.children[0];
  if (!(mesh instanceof THREE.Mesh)) throw new Error("missing test mesh");
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Int16BufferAttribute(
      [0, 0, 0, 32767, 0, 0, 0, 32767, 0],
      3,
      true,
    ),
  );
  geometry.setAttribute(
    "normal",
    new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3),
  );
  geometry.setAttribute(
    "uv",
    new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2),
  );
  mesh.geometry = geometry;
  mesh.position.x = 4;
  const batch = createAmbientVehicleMesh(model, 1);
  expect(batch.geometry.getAttribute("position").getX(1)).toBe(5);
  disposeAmbientFleet([batch]);
});
