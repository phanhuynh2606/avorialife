import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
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

