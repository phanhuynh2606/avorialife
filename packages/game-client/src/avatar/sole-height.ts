import {
  AttachedBindMode,
  Mesh,
  Vector3,
  type BufferGeometry,
  type SkinnedMesh,
} from "three/webgpu";

const shoeIndices = new WeakMap<BufferGeometry, Map<string, number[]>>();

// Pose clones share geometry. Only the weights decide membership, never the current pose.
export function shoeCandidates(
  geometry: BufferGeometry,
  ankle: number,
  toe: number,
) {
  const key = `${ankle}:${toe}`;
  const cache = shoeIndices.get(geometry) ?? new Map<string, number[]>();
  const cached = cache.get(key);
  if (cached) return cached;
  const { skinIndex, skinWeight } = geometry.attributes;
  const indices: number[] = [];
  for (let index = 0; index < skinIndex!.count; index++) {
    let weight = 0;
    for (let joint = 0; joint < 4; joint++) {
      const bone = skinIndex!.getComponent(index, joint);
      if (bone === ankle || bone === toe)
        weight += skinWeight!.getComponent(index, joint);
    }
    if (weight > 0.9) indices.push(index);
  }
  cache.set(key, indices);
  shoeIndices.set(geometry, cache);
  return indices;
}

/** Sample the same shoe vertices as getVertexPosition, with only world Y varying per pose. */
export function soleHeight(
  mesh: SkinnedMesh,
  points: readonly { index: number }[],
) {
  const point = new Vector3();
  const { geometry, skeleton } = mesh;
  const initialMorph = mesh.morphTargetInfluences?.slice();
  const sampleMesh = () => {
    let low = Infinity;
    for (const { index } of points)
      low = Math.min(
        low,
        mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld).y,
      );
    return low;
  };
  if (mesh.bindMode !== AttachedBindMode) return sampleMesh;

  // In attached mode matrixWorld cancels bindMatrixInverse. Transform the bind
  // position into each influencing bone's local space just once per clip.
  const { skinIndex, skinWeight } = geometry.attributes;
  const influences = points.map(({ index }) => {
    // Include static morphs (e.g. helmet hair) before applying the skin.
    const bind = Mesh.prototype.getVertexPosition
      .call(mesh, index, new Vector3())
      .applyMatrix4(mesh.bindMatrix);
    const terms = [];
    for (let joint = 0; joint < 4; joint++) {
      const weight = skinWeight!.getComponent(index, joint);
      if (!weight) continue;
      const bone = skinIndex!.getComponent(index, joint);
      point
        .copy(bind)
        .applyMatrix4(skeleton.boneInverses[bone]!)
        .multiplyScalar(weight);
      terms.push({
        matrix: skeleton.bones[bone]!.matrixWorld.elements,
        x: point.x,
        y: point.y,
        z: point.z,
        weight,
      });
    }
    return terms;
  });
  return () => {
    if (
      initialMorph?.some(
        (weight, i) => weight !== mesh.morphTargetInfluences?.[i],
      )
    )
      return sampleMesh();
    let low = Infinity;
    for (const terms of influences) {
      let height = 0;
      for (const { matrix, x, y, z, weight } of terms)
        height +=
          matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13] * weight;
      low = Math.min(low, height);
    }
    return low;
  };
}
