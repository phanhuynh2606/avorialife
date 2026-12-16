import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { HANOI_SURFACE } from "@avoria/game-config";

/** Hạ đáy và mép vát trên geometry riêng của cảnh phố, giữ cửa và bậc ngang vỉa hè. */
export function extendBuildingBase(
  geometry: THREE.BufferGeometry,
  floorY: number,
  bevel = 0,
) {
  const positions = geometry.getAttribute("position");
  const offset = HANOI_SURFACE.ground - floorY;
  for (let i = 0; i < positions.count; i++) {
    const y = positions.getY(i);
    if (Math.abs(y) < bevel + 1e-5) positions.setY(i, y + offset);
  }
  if (geometry.boundingBox) geometry.computeBoundingBox();
  if (geometry.boundingSphere) geometry.computeBoundingSphere();
  return geometry;
}

export function merge(parts: THREE.BufferGeometry[]) {
  if (!parts.length) return null;
  const result = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return result;
}

export function paintGeometry(geometry: THREE.BufferGeometry, color: string) {
  const tint = new THREE.Color(color);
  const count = geometry.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) tint.toArray(colors, i * 3);
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

