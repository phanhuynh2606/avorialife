import * as THREE from "three/webgpu";

type AttributeData = Pick<THREE.BufferAttribute, "array" | "itemSize" | "normalized">;
export type GeometryData = {
  attributes: Record<string, AttributeData>;
  index?: AttributeData;
  sphere: [number, number, number, number];
  groups: THREE.BufferGeometry["groups"];
};
function attribute({ array, itemSize, normalized }: THREE.BufferAttribute): AttributeData {
  return { array, itemSize, normalized };
}

export function packGeometry(geometry: THREE.BufferGeometry): GeometryData {
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  const { center, radius } = geometry.boundingSphere!;
  const data: GeometryData = {
    attributes: Object.fromEntries(
      Object.entries(geometry.attributes).map(([name, attr]) => [name, attribute(attr as THREE.BufferAttribute)]),
    ),
    index: geometry.index ? attribute(geometry.index) : undefined,
    sphere: [center.x, center.y, center.z, radius],
    groups: geometry.groups,
  };
  geometry.dispose();
  return data;
}

export function geometryArrays(part: GeometryData) {
  return part.index ? [...Object.values(part.attributes), part.index] : Object.values(part.attributes);
}

export function restoreGeometry(part: GeometryData) {
  const geometry = new THREE.BufferGeometry();
  for (const [name, { array, itemSize, normalized }] of Object.entries(part.attributes)) {
    geometry.setAttribute(name, new THREE.BufferAttribute(array, itemSize, normalized));
  }
  if (part.index) geometry.setIndex(new THREE.BufferAttribute(part.index.array, 1));
  const [x, y, z, radius] = part.sphere;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, y, z), radius);
  geometry.groups = part.groups;
  return geometry;
}
