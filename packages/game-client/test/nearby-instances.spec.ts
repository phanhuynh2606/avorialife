import { expect, it, vi } from "vitest";
import * as THREE from "three/webgpu";
import { createNearbyInstanceCuller } from "../src/hooks/use-nearby-instances";
import { createTreeBatchUpdate } from "../src/hooks/use-street-tree-instances";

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
  expect(bounds).toHaveBeenCalledTimes(1);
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
  const cullAt = (x: number) => update(camera.setX(x), 36, matrix, color);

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
  expect(bounds).toHaveBeenCalledTimes(2);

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
