import * as THREE from "three/webgpu";
import {
  attribute,
  cos,
  normalLocal,
  positionLocal,
  sin,
  vec3,
} from "three/tsl";

// The car atlas merges body, rims and tires. Weld seams for connectivity only,
// leaving normals, UVs and indices untouched for the instanced draw.
export function bindCarWheels(
  geometry: THREE.BufferGeometry,
  joints: Float32Array,
) {
  const positions = geometry.getAttribute("position");
  const indices = geometry.index!;
  const parents = new Int32Array(positions.count);
  const seen = new Map<string, number>();
  const point = new THREE.Vector3();
  for (let i = 0; i < parents.length; i++) {
    point.fromBufferAttribute(positions, i);
    const key = [point.x, point.y, point.z].join(",");
    parents[i] = seen.get(key) ?? i;
    seen.set(key, parents[i]!);
  }
  function root(i: number) {
    while (parents[i] !== i) {
      parents[i] = parents[parents[i]!]!;
      i = parents[i]!;
    }
    return i;
  }
  for (let i = 0; i < indices.count; i += 3) {
    const first = root(indices.getX(i));
    parents[root(indices.getX(i + 1))] = first;
    parents[root(indices.getX(i + 2))] = first;
  }
  const bounds = new Map<number, THREE.Box3>();
  for (let i = 0; i < parents.length; i++) {
    const id = root(i);
    const box = bounds.get(id) ?? new THREE.Box3();
    bounds.set(id, box.expandByPoint(point.fromBufferAttribute(positions, i)));
  }
  const tires = [...bounds.values()].filter((box) => {
    const size = box.getSize(new THREE.Vector3());
    return (
      box.min.y < 0.03 &&
      size.y > 0.5 &&
      size.x < size.y &&
      Math.abs(size.y - size.z) < 0.08
    );
  });
  if (tires.length !== 4) return;
  for (const tire of tires) {
    const center = tire.getCenter(new THREE.Vector3());
    const radius = (tire.max.z - tire.min.z) / 2;
    // Detached rims sit completely inside the tire bounds.
    for (let i = 0; i < parents.length; i++) {
      if (tire.containsBox(bounds.get(root(i))!))
        joints.set([center.y, center.z, 1 / radius, center.x], i * 4);
    }
  }
}

// Three r186 applies instanceMatrix before positionNode. Pivots are model-local,
// so animate positions and normals before the stock instancing transform.
export class AmbientMaterial extends THREE.MeshStandardNodeMaterial {
  localPosition: typeof normalLocal = positionLocal;
  localNormal: typeof normalLocal = normalLocal;

  override setupPosition(builder: THREE.NodeBuilder) {
    positionLocal.assign(this.localPosition);
    normalLocal.assign(this.localNormal);
    return super.setupPosition(builder);
  }
}

// +Z is forward. Roll in the wheel frame before steering about its own Y axis.
export function animateWheels(material: AmbientMaterial) {
  const joint = attribute<"vec4">("ambientJoint", "vec4");
  const motion = attribute<"vec2">("ambientMotion", "vec2");
  const roll = motion.x.mul(joint.z);
  const steer = joint.y
    .greaterThan(0)
    .and(joint.z.greaterThan(0))
    .select(motion.y, 0);
  const pivot = joint.wxy;
  function rotate(p: typeof normalLocal) {
    const y = p.y.mul(cos(roll)).sub(p.z.mul(sin(roll)));
    const z = p.y.mul(sin(roll)).add(p.z.mul(cos(roll)));
    return vec3(
      p.x.mul(cos(steer)).add(z.mul(sin(steer))),
      y,
      z.mul(cos(steer)).sub(p.x.mul(sin(steer))),
    );
  }
  material.localPosition = rotate(positionLocal.sub(pivot)).add(pivot);
  material.localNormal = rotate(normalLocal);
}
