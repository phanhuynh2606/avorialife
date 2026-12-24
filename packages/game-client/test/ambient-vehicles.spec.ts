import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { AMBIENT_VEHICLE_MODELS } from "@avoria/assets-manifest";
import { spawnRoadUser } from "../src/hanoi/ambient-traffic";
import {
  createAmbientFleet,
  createAmbientVehicleMesh,
  disposeAmbientFleet,
  STREET_RIDERS,
} from "../src/hanoi/ambient-vehicles";

it("loads the baked walker in one draw under the near-model budget", async () => {
  const bytes = readFileSync(
    new URL("../../../apps/web/public/models/npcs/walkers/nam.glb", import.meta.url),
  );
  expect(bytes.length).toBeLessThan(60_000);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const poses = new THREE.Texture();
  loader.register((parser) => ({
    name: "walker-poses",
    beforeRoot: async () => {
      parser.cache.add("texture:0", Promise.resolve(poses));
    },
  }));
  const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, "");
  const fleet = createAmbientFleet("walker", 32, [scene]);
  expect(fleet).toHaveLength(1);
  const walker = fleet[0]!;
  expect(walker.geometry.groups).toHaveLength(0);
  expect(walker.geometry.index!.count / 3).toBeLessThan(1500);
  expect(walker.paint?.count).toBe(32);
  expect(poses.wrapT).toBe(THREE.RepeatWrapping);
  disposeAmbientFleet(fleet);
});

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
  expect(batch.material.localPosition).toBeTruthy();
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

it("gộp từng dáng lái và xe thành một draw, chỉ nhuộm áo", async () => {
  const bytes = readFileSync(
    new URL("../../../apps/web/public" + STREET_RIDERS, import.meta.url),
  );
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const atlas = new THREE.Texture();
  loader.register((parser) => ({
    name: "rider-atlas",
    beforeRoot: async () => {
      parser.cache.add("texture:0", Promise.resolve(atlas));
    },
  }));
  const { scene: riders } = await loader.parseAsync(
    Uint8Array.from(bytes).buffer,
    "",
  );
  for (const url of AMBIENT_VEHICLE_MODELS.motorbike) {
    const bytes = readFileSync(
      new URL("../../../apps/web/public" + url, import.meta.url),
    );
    const { scene: bike } = await loader.parseAsync(
      Uint8Array.from(bytes).buffer,
      "",
    );
    const batch = createAmbientVehicleMesh(bike, 12, riders);
    let bikeTriangles = 0;
    bike.traverse((node) => {
      if (node instanceof THREE.Mesh)
        bikeTriangles += node.geometry.index.count / 3;
    });
    const riderTriangles = batch.geometry.index!.count / 3 - bikeTriangles;
    expect(bikeTriangles).toBeGreaterThan(0);
    expect(bikeTriangles).toBeLessThan(1200);
    expect(riderTriangles).toBeGreaterThan(0);
    expect(riderTriangles).toBeLessThan(1500);
    const joints = batch.geometry.getAttribute("ambientJoint");
    const axles = new Set<number>();
    for (let i = 0; i < joints.count; i++)
      if (joints.getZ(i)) axles.add(joints.getY(i));
    expect(axles.size).toBe(2);
    expect(batch.geometry.groups).toHaveLength(0);
    expect(batch.paint?.count).toBe(12);
    expect(batch.mesh.instanceColor).toBeNull();
    const surface = batch.geometry.getAttribute("ambientSurface");
    const regions = new Set(
      Array.from({ length: surface.count }, (_, i) => surface.getX(i)),
    );
    expect(regions).toEqual(new Set([0, -2, -3]));
    disposeAmbientFleet([batch]);
  }
  atlas.dispose();
});

it.each(AMBIENT_VEHICLE_MODELS.car)(
  "binds four independent wheels without splitting the draw for %s",
  async (url) => {
    const bytes = readFileSync(
      new URL("../../../apps/web/public" + url, import.meta.url),
    );
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    // Keep the actual compressed geometry. Node does not decode browser images.
    const texture = new THREE.Texture();
    loader.register((parser) => ({
      name: "test-texture",
      beforeRoot: async () => {
        parser.cache.add("texture:0", Promise.resolve(texture));
      },
    }));
    const { scene } = await loader.parseAsync(
      Uint8Array.from(bytes).buffer,
      "",
    );
    scene.name = url.split("/").at(-1)!;
    const batch = createAmbientVehicleMesh(scene, 2);
    const npc = spawnRoadUser(
      "car",
      {
        a: { x: 0, y: 0 },
        b: { x: 0, y: 10 },
        yaw: 0,
        length: 10,
        links: [{ to: 0 }],
      },
      0,
      batch.geometry.boundingBox,
    );
    const bounds = new THREE.Box3().setFromObject(scene, true);
    expect(npc.halfWidth).toBeGreaterThanOrEqual(
      Math.max(-bounds.min.x, bounds.max.x) - 1e-5,
    );
    expect(npc.halfLength).toBeGreaterThanOrEqual(
      Math.max(-bounds.min.z, bounds.max.z) - 1e-5,
    );
    const joints = batch.geometry.getAttribute("ambientJoint");
    const axes = new Map<string, number>();
    for (let i = 0; i < joints.count; i++) {
      if (!joints.getZ(i)) continue;
      const key = [joints.getW(i), joints.getX(i), joints.getY(i)].join(",");
      axes.set(key, (axes.get(key) ?? 0) + 1);
    }
    expect(axes.size).toBe(4);
    expect(Math.min(...axes.values())).toBeGreaterThan(100);
    expect(batch.geometry.index!.count / 3).toBeLessThan(1500);
    expect(batch.motion.itemSize).toBe(3);
    const surface = batch.geometry.getAttribute("ambientSurface");
    expect(batch.paint?.count).toBe(2);
    expect(batch.mesh.instanceColor).toBeNull();
    let painted = 0;
    for (let i = 0; i < surface.count; i++) {
      if (!surface.getX(i)) continue;
      painted++;
      expect(joints.getZ(i)).toBe(0);
      expect(surface.getY(i)).toBe(0);
    }
    expect(painted).toBeGreaterThan(0);
    const positions = batch.geometry.getAttribute("position");
    let rearLights = 0;
    for (let i = 0; i < surface.count; i++)
      if (surface.getY(i) > 0 && positions.getZ(i) < 0) rearLights++;
    // lp2 has only front-facing Bright geometry.
    expect(rearLights > 0).toBe(!url.endsWith("/npc_lp2.glb"));
    expect(batch.geometry.groups).toHaveLength(0);
    disposeAmbientFleet([batch]);
    texture.dispose();
  },
);
