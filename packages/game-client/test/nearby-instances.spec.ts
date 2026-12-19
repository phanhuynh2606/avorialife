import { expect, it, vi } from "vitest";
import * as THREE from "three/webgpu";
import { createNearbyInstanceCuller } from "../src/hooks/use-nearby-instances";
import { createTreeBatchUpdate, limitTreeShadows } from "../src/hooks/use-street-tree-instances";
import { createPropBatchUpdate } from "../src/hanoi/HanoiPropsLayer";

it("chỉ bỏ cây cuối lô ngoài vùng bóng và trả đủ cây cho cảnh chính", () => {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 3);
  mesh.position.set(100, 0, -5);
  mesh.updateMatrixWorld();
  const camera = new THREE.OrthographicCamera(-2, 2, 2, -2, 1, 10);
  const matrix = new THREE.Matrix4();
  [0, -97, -80].forEach((x, i) => mesh.setMatrixAt(i, matrix.makeScale(2, 2, 2).setPosition(x, 0, 0)));
  const before = mesh.onBeforeShadow;
  const restore = limitTreeShadows(mesh);
  for (const [total, visible] of [[3, 2], [1, 0]] as const) {
    mesh.count = total;
    Reflect.apply(mesh.onBeforeShadow, mesh, [null, null, null, camera]);
    expect(mesh.count).toBe(visible);
    Reflect.apply(mesh.onAfterShadow, mesh, []);
    expect(mesh.count).toBe(total);
  }
  restore();
  expect(mesh.onBeforeShadow).toBe(before);
});

it("hides a canopy around the camera or on the sightline and restores it when the sightline clears", () => {
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.MeshBasicMaterial();
  const crown = new THREE.InstancedMesh(geometry, material, 3);
  const trunks = new THREE.InstancedMesh(geometry, material, 3);
  const trees = [0, 5, 10].map((x) => ({
    position: [x, 0, 0] as [number, number, number],
    rotationY: 0,
    scale: 1,
  }));
  const bounds = new THREE.Box3(new THREE.Vector3(-1, 2, -1), new THREE.Vector3(1, 4, 1));
  const updateCrown = createTreeBatchUpdate(crown, trees, true, undefined, bounds);
  const updateTrunks = createTreeBatchUpdate(trunks, trees, false);
  const target = new THREE.Vector3(8, 2.5, 0);
  updateCrown(0, 0, 3, target);
  updateTrunks(0, 0, 3, target);
  expect(crown.count).toBe(1);
  expect(trunks.count).toBe(3);
  const matrix = new THREE.Matrix4();
  crown.getMatrixAt(0, matrix);
  expect(matrix.elements[12]).toBe(10);

  updateCrown(0, 0, 0.5, target.set(8, 0.5, 0));
  expect(crown.count).toBe(3);
  updateCrown(0, 0, 3, target.set(8, 2.5, 0));
  updateCrown(0, 0, 3);
  expect(crown.count).toBe(3);
  crown.dispose();
  trunks.dispose();
  geometry.dispose();
  material.dispose();
});

it("refreshes the shadow bounds when a distant trunk returns in a cached slot", () => {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2);
  const update = createTreeBatchUpdate(mesh, [0, 240].map((x) => ({
    position: [x, 0, 0] as [number, number, number], rotationY: 0, scale: 1,
  })), false, 250);
  const far = new THREE.Vector3(240, 0, 0);
  const bounds = vi.spyOn(mesh, "computeBoundingSphere");
  update(0, 0);
  expect(mesh.boundingSphere?.containsPoint(far)).toBe(true);
  update(-20, 0);
  expect(mesh.boundingSphere?.containsPoint(far)).toBe(false);
  update(-21, 0);
  expect(bounds).toHaveBeenCalledTimes(2);
  update(0, 0);
  expect(mesh.boundingSphere?.containsPoint(far)).toBe(true);
  mesh.geometry.dispose();
  mesh.material.dispose();
  mesh.dispose();
});

it("retains leaf buffers inside the LOD band and restores trees after leaving it", () => {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2);
  const update = createTreeBatchUpdate(mesh, [0, 240].map((x) => ({
    position: [x, 0, 0], rotationY: 0, scale: 1,
  })), true);
  const bounds = vi.spyOn(mesh, "computeBoundingSphere");
  update(0, 0);
  const version = mesh.instanceMatrix.version;
  update(100, 0);
  expect(mesh.count).toBe(1);
  expect(mesh.instanceMatrix.version).toBe(version);
  expect(bounds).not.toHaveBeenCalled();
  update(110, 0);
  expect(mesh.count).toBe(0);
  update(240, 0);
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(0, matrix);
  expect(matrix.elements[12]).toBe(240);
  expect(mesh.count).toBe(1);
  update(0, 0);
  mesh.getMatrixAt(0, matrix);
  expect(matrix.elements[12]).toBe(0);
  mesh.geometry.dispose();
  mesh.material.dispose();
  mesh.dispose();
});

it("updates GPU buffers only when the visible instances change", () => {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshBasicMaterial();
  const mesh = new THREE.InstancedMesh(geometry, material, 3);
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  const camera = new THREE.Vector3();
  for (const [index, x] of [0, 10, 20].entries()) {
    mesh.setMatrixAt(index, matrix.makeTranslation(x, 0, 0));
    mesh.setColorAt(index, color.setRGB(index / 2, 0, 0));
  }
  const bounds = vi.spyOn(mesh, "computeBoundingSphere");
  const update = createNearbyInstanceCuller(mesh);
  const cullAt = (x: number) => update(camera.setX(x), 36);

  cullAt(10);
  expect(mesh.count).toBe(1);
  expect(bounds).toHaveBeenCalledTimes(1);
  const matrixVersion = mesh.instanceMatrix.version;
  const colorVersion = mesh.instanceColor!.version;

  cullAt(11);
  expect(mesh.instanceMatrix.version).toBe(matrixVersion);
  expect(mesh.instanceColor!.version).toBe(colorVersion);
  expect(bounds).toHaveBeenCalledTimes(1);

  cullAt(20);
  mesh.getMatrixAt(0, matrix);
  mesh.getColorAt(0, color);
  expect(matrix.elements[12]).toBe(20);
  expect(color.r).toBe(1);
  expect(mesh.instanceMatrix.version).toBe(matrixVersion + 1);
  expect(bounds).toHaveBeenCalledTimes(1);

  cullAt(40);
  expect(mesh.visible).toBe(false);
  cullAt(0);
  mesh.getMatrixAt(0, matrix);
  expect(mesh.visible).toBe(true);
  expect(matrix.elements[12]).toBe(0);

  mesh.dispose();
  geometry.dispose();
  material.dispose();
});

it("keeps unchanged prop batches intact and updates every mesh part when a slot changes", () => {
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.MeshBasicMaterial();
  const meshes = Array.from({ length: 2 }, () => new THREE.InstancedMesh(geometry, material, 3));
  const poses = [0, 10, 20].map((x) => new THREE.Matrix4().makeTranslation(x, 0, 0));
  const update = createPropBatchUpdate(meshes, poses, 6);
  const camera = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const bounds = meshes.map((mesh) => vi.spyOn(mesh, "computeBoundingSphere"));
  const versions = () => meshes.map((mesh) => mesh.instanceMatrix.version);

  update();
  const initial = versions();
  update(camera.setX(1));
  update(camera.setX(2));
  for (const mesh of meshes) {
    expect(mesh.boundingSphere?.containsPoint(new THREE.Vector3(20.5, 0, 0))).toBe(true);
    expect(mesh.boundingSphere?.containsPoint(new THREE.Vector3(-0.5, 0, 0))).toBe(true);
  }
  expect(versions()).toEqual(initial);
  expect(meshes.map((mesh) => mesh.count)).toEqual([1, 1]);
  for (const compute of bounds) expect(compute).not.toHaveBeenCalled();

  update(camera.setX(10));
  expect(versions()).toEqual(initial.map((version) => version + 1));
  for (const mesh of meshes) {
    mesh.getMatrixAt(0, matrix);
    expect(matrix.elements[12]).toBe(10);
  }
  update(camera.setX(40));
  expect(meshes.every((mesh) => !mesh.visible)).toBe(true);
  update(camera.setX(10));
  expect(meshes.every((mesh) => mesh.visible)).toBe(true);
  expect(versions()).toEqual(initial.map((version) => version + 1));

  for (const mesh of meshes) mesh.dispose();
  geometry.dispose();
  material.dispose();
});

it("only rewrites one slot when the first of several nearby instances leaves", () => {
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.MeshBasicMaterial();
  const mesh = new THREE.InstancedMesh(geometry, material, 4);
  const poses = [0, 5, 10, 15].map((x) => new THREE.Matrix4().makeTranslation(x, 0, 0));
  const update = createPropBatchUpdate([mesh], poses, 12);
  update();
  mesh.instanceMatrix.clearUpdateRanges();
  update(new THREE.Vector3(13, 0, 0));
  expect(mesh.count).toBe(3);
  expect(mesh.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 16 }]);
  const matrix = new THREE.Matrix4();
  expect([0, 1, 2].map((slot) => {
    mesh.getMatrixAt(slot, matrix);
    return matrix.elements[12];
  })).toEqual([15, 5, 10]);
  mesh.dispose();
  geometry.dispose();
  material.dispose();
});
