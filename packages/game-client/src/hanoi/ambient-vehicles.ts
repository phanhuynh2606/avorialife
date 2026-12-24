import * as THREE from "three/webgpu";
import {
  attribute,
  float,
  mix,
  positionGeometry,
  texture,
  uniformArray,
  uv,
  vec2,
  vec3,
  vertexColor,
} from "three/tsl";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  AmbientMaterial,
  animateWheels,
  bindCarWheels,
} from "./ambient-wheels";
import { createAmbientMesh, type VehicleKind } from "./ambient-models";

export const STREET_RIDERS = "/models/characters/street-riders.glb";

const BRAKE_BOOST = 3;
// Ô màu thân xe trong atlas chung, tính từ góc trên trái. Mâm và kính có thể dùng cùng ô.
const ATLAS_COLUMNS = 25;
const ATLAS_ROWS = 18;
const BODY_SWATCH: Record<string, readonly [number, number]> = {
  "npc_lp2.glb": [0, 9],
  "npc_lp3.glb": [24, 8],
  "npc_lp4.glb": [24, 7],
  "npc_lp7.glb": [16, 11],
  "npc_lp8.glb": [0, 10],
  "npc_lp9.glb": [24, 7],
  "npc_lp10.glb": [24, 17],
};
const TAIL_IDLE = 0.15;
const BRAKE_RED = vec3(BRAKE_BOOST, 0.04, 0.01);
// Vùng phản quang đo trên các GLB thiếu vật liệu Bright ở đuôi (mét, trục +Z hướng trước).
const CAR_TAIL = {
  x: 0.67,
  y: 0.95,
  z: -1.92,
  halfWidth: 0.16,
  halfHeight: 0.07,
};
const BIKE_TAIL = {
  x: 0,
  y: 0.6,
  z: -0.55,
  halfWidth: 0.11,
  halfHeight: 0.055,
};

// The bicycle is unlit, while the other GLBs use PBR materials.
export function isAmbientModelMesh(
  object: THREE.Object3D,
): object is THREE.Mesh<
  THREE.BufferGeometry,
  THREE.MeshStandardMaterial | THREE.MeshBasicMaterial
> {
  return (
    "isMesh" in object &&
    object.isMesh === true &&
    "material" in object &&
    !!object.material &&
    !Array.isArray(object.material) &&
    typeof object.material === "object" &&
    "map" in object.material
  );
}

/** Bake transforms and material regions once: one draw per model, including its rider. */
export function createAmbientVehicleMesh(
  scene: THREE.Group,
  count: number,
  riders?: THREE.Group,
) {
  scene.updateMatrixWorld(true);
  const bicycle = !!scene.getObjectByName("crank");
  const swatch = BODY_SWATCH[scene.name];
  const parts: THREE.BufferGeometry[] = [];
  let hasRearLight = false;
  let map: THREE.Texture | null = null;
  scene.traverse((object) => {
    if (!isAmbientModelMesh(object)) return;
    const source = object.material;
    const glass = source.name === "Glass" && !source.map;
    if (!glass && map && source.map !== map)
      throw new Error("NPC vehicle must use one shared texture");
    if (!glass) map = source.map;
    const geometry = object.geometry.clone();
    // Quantized GLBs and the procedural rider need matching Float32 attributes to merge.
    for (const name of Object.keys(geometry.attributes)) {
      if (!["position", "normal", "uv"].includes(name))
        geometry.deleteAttribute(name);
    }
    for (const name of ["position", "normal", "uv"]) {
      const sourceAttribute = geometry.getAttribute(name);
      const size = name === "uv" ? 2 : 3;
      const values = new Float32Array(sourceAttribute.count * size);
      for (let i = 0; i < sourceAttribute.count; i++)
        for (let c = 0; c < size; c++)
          values[i * size + c] = sourceAttribute.getComponent(i, c);
      geometry.setAttribute(name, new THREE.BufferAttribute(values, size));
    }
    geometry.applyMatrix4(object.matrixWorld);
    if (!geometry.index)
      geometry.setIndex(
        Array.from(
          { length: geometry.getAttribute("position").count },
          (_, i) => i,
        ),
      );
    const vertices = geometry.getAttribute("position").count;
    const joint = new THREE.Vector3();
    const wheel = object.name.startsWith("wheel_");
    if (wheel) object.getWorldPosition(joint);
    const joints = new Float32Array(vertices * 4);
    const surface = new Float32Array(vertices * 3);
    const bright = source.name === "Bright" ? 1.8 : 0;
    const positions = geometry.getAttribute("position");
    const colors = new THREE.BufferAttribute(
      new Float32Array(vertices * 3).fill(1),
      3,
    );
    for (let i = 0; i < vertices; i++) {
      if (glass)
        colors.setXYZ(i, source.color.r, source.color.g, source.color.b);
      if (bright && positions.getZ(i) < 0) hasRearLight = true;
      joints.set(
        [joint.y, joint.z, wheel ? 1 / (bicycle ? 0.2856 : 0.271) : 0, joint.x],
        i * 4,
      );
      surface.set(
        [
          glass ? -1 : 0,
          bright,
          "roughness" in source ? source.roughness : 0.9,
        ],
        i * 3,
      );
    }
    if (source.name === "Texture") {
      bindCarWheels(geometry, joints);
      if (swatch) {
        const uv = geometry.getAttribute("uv");
        for (let i = 0; i < vertices; i++) {
          if (
            !joints[i * 4 + 2] &&
            Math.floor(uv.getX(i) * ATLAS_COLUMNS) === swatch[0] &&
            Math.floor(uv.getY(i) * ATLAS_ROWS) === swatch[1]
          )
            surface[i * 3] = 1;
        }
      }
    }
    geometry.setAttribute("ambientJoint", new THREE.BufferAttribute(joints, 4));
    geometry.setAttribute(
      "ambientSurface",
      new THREE.BufferAttribute(surface, 3),
    );
    geometry.setAttribute("color", colors);
    parts.push(geometry);
  });
  const twoWheeler = !!scene.getObjectByName("wheel_rear");
  const person =
    twoWheeler && riders?.getObjectByName(bicycle ? "Cyclist" : "Scooter");
  let atlas: THREE.Texture | null = null;
  if (person && isAmbientModelMesh(person) && person.material.map) {
    atlas = person.material.map;
    const geometry = person.geometry.clone();
    const uv = geometry.getAttribute("uv");
    const surfaces = new Float32Array(uv.count * 3);
    for (let i = 0; i < uv.count; i++) {
      // Chỉ ô áo trắng trên hàng cuối atlas nhận màu riêng của từng người.
      const shirt = uv.getY(i) > 0.875 && Math.floor(uv.getX(i) * 8) === 2;
      surfaces.set([shirt ? -3 : -2, 0, 0.8], i * 3);
    }
    geometry.setAttribute(
      "ambientSurface",
      new THREE.BufferAttribute(surfaces, 3),
    );
    geometry.setAttribute(
      "ambientJoint",
      new THREE.BufferAttribute(new Float32Array(uv.count * 4), 4),
    );
    geometry.setAttribute(
      "color",
      new THREE.BufferAttribute(new Float32Array(uv.count * 3).fill(1), 3),
    );
    parts.push(geometry);
  } else if (twoWheeler) {
    const rider = createAmbientMesh(
      "motorbike",
      1,
      bicycle ? "bicycle" : "ebike",
    );
    const geometry = rider.geometry;
    geometry.deleteAttribute("ambientMotion");
    // Saddle tops measured at 0.816 m / 0.845 m; the block rider's hips start at 0.81 m.
    geometry.translate(0, bicycle ? 0 : 0.03, bicycle ? -0.05 : 0);
    const vertices = geometry.getAttribute("position").count;
    geometry.setAttribute(
      "uv",
      new THREE.BufferAttribute(new Float32Array(vertices * 2), 2),
    );
    const surface = new Float32Array(vertices * 3);
    for (let i = 0; i < vertices; i++) surface.set([1, 0, 0.85], i * 3);
    geometry.setAttribute(
      "ambientSurface",
      new THREE.BufferAttribute(surface, 3),
    );
    parts.push(geometry);
    rider.material.dispose();
    rider.mesh.dispose();
  }
  const geometry = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  if (!geometry || !map)
    throw new Error(
      `NPC vehicle has no textured geometry: ${scene.name}, parts=${parts.length}, map=${!!map}`,
    );
  const motion = new THREE.InstancedBufferAttribute(
    new Float32Array(count * 3),
    3,
  ).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("ambientMotion", motion);
  const material = new AmbientMaterial({
    map,
    side: THREE.DoubleSide,
  });
  const surface = attribute<"vec3">("ambientSurface", "vec3");
  const color = texture(map).rgb;
  // instanceColor nhân màu cả xe, nên chỉ trộn màu sơn trên phần thân đã đánh dấu.
  const paint =
    swatch || atlas
      ? new THREE.InstancedBufferAttribute(
          new Float32Array(count * 3),
          3,
        ).setUsage(THREE.DynamicDrawUsage)
      : undefined;
  if (paint) geometry.setAttribute("ambientPaint", paint);
  if (atlas && paint) {
    const cloth = texture(atlas).rgb;
    const tint = attribute<"vec3">("ambientPaint", "vec3");
    material.colorNode = surface.x
      .lessThan(-1)
      .select(surface.x.lessThan(-2).select(cloth.mul(tint), cloth), color);
  } else {
    // Kính dùng màu đỉnh (-1) để giữ chung một draw với atlas (0) và sơn (1).
    material.colorNode = mix(
      surface.x.lessThan(0).select(vertexColor().rgb, color),
      paint
        ? color.mul(attribute<"vec3">("ambientPaint", "vec3"))
        : vertexColor().rgb,
      surface.x.max(0),
    );
  }
  material.roughnessNode = surface.z;
  const braking = attribute<"vec3">("ambientMotion", "vec3").z;
  // positionLocal đã qua instanceMatrix nên sẽ nhận nhầm đầu/đuôi khi xe đổi hướng.
  const rear = positionGeometry.z.lessThan(0);
  let emission = color
    .mul(surface.y)
    .mul(rear.select(braking.mul(BRAKE_BOOST).add(TAIL_IDLE), 1));
  if (!hasRearLight) {
    const tail = twoWheeler ? BIKE_TAIL : CAR_TAIL;
    const reflector = positionGeometry.z
      .lessThan(tail.z)
      .and(positionGeometry.y.sub(tail.y).abs().lessThan(tail.halfHeight))
      .and(positionGeometry.x.abs().sub(tail.x).abs().lessThan(tail.halfWidth));
    emission = emission.add(reflector.select(BRAKE_RED.mul(braking), vec3(0)));
  }
  material.emissiveNode = emission;
  animateWheels(material);
  // Đo sau khi gộp để hộp chứa cả các bộ phận đã biến đổi theo node GLB.
  geometry.computeBoundingBox();
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = `hanoi-ambient-${scene.name}`;
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  if (!paint) {
    mesh.setColorAt(0, new THREE.Color("white"));
    mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  }
  return {
    mesh,
    geometry,
    material,
    motion,
    paint,
    capacity: count,
    textured: true,
  };
}

const WALKERS = ["nam", "nam-hoodie", "nu", "nu-aodai"];
/** Mỗi người đi bộ có bản gần rồi bản xa, xếp cạnh nhau. */
export const WALKER_URLS = WALKERS.flatMap((name) =>
  ["", "-far"].map((lod) => `/models/npcs/walkers/${name}${lod}.glb`),
);
export const SHIRT_COLORS = [
  "#f4f1ea", "#a9cfe0", "#6f93b8", "#c4614c", "#dba53a", "#8fae7c", "#e3a7a9", "#4a5568",
].map((color) => new THREE.Color(color));
export const PANTS_COLORS = [
  "#3f5a7d", "#2c2f36", "#6d7077", "#a18a63", "#63493a", "#e5dccb",
].map((color) => new THREE.Color(color));
const STRIDE = 1.41;

export function createWalker(scene: THREE.Group, count: number) {
  const body = scene.children[0];
  if (!body || !isAmbientModelMesh(body) || !body.material.map)
    throw new Error("Walker must have one mesh and a pose texture");

  const geometry = body.geometry.clone();
  geometry.computeVertexNormals();
  const motion = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  const paint = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  geometry.setAttribute("ambientMotion", motion.setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("ambientPaint", paint.setUsage(THREE.DynamicDrawUsage));
  const material = new AmbientMaterial({ roughness: 0.9 });
  // Sample one column per vertex. Both backends interpolate the wrap between poses.
  const poses = body.material.map;
  poses.colorSpace = THREE.NoColorSpace;
  poses.generateMipmaps = false;
  poses.minFilter = poses.magFilter = THREE.LinearFilter;
  poses.wrapT = THREE.RepeatWrapping;
  const walk = attribute<"vec3">("ambientMotion", "vec3");
  // The planted foot travels 0.57 m over 8 of the clip's 19.84 frames.
  const phase = walk.x.div(STRIDE).add(0.5 / 12);
  const sample = texture(poses, vec2(uv().x, phase)).level(float(0));
  material.localPosition = sample.rgb.mul(vec3(1, 255 / 128, 1.5)).sub(vec3(0.5, 0, 0.75));
  // Áo lấy màu riêng từng người, quần lấy theo số thứ tự trong bảng ở motion.y.
  const pants = uniformArray<"vec3">(PANTS_COLORS.map(({ r, g, b }) => new THREE.Vector3(r, g, b)), "vec3").element(walk.y.add(0.5).toInt());
  const outfit = uv().y.greaterThan(0.75).select(pants, attribute<"vec3">("ambientPaint", "vec3"));
  material.colorNode = uv().y.greaterThan(0.25).select(outfit, vertexColor().rgb);
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = "hanoi-ambient-walker";
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return { mesh, geometry, material, motion, paint, capacity: count, textured: true };
}

export function createAmbientFleet(
  kind: VehicleKind,
  count: number,
  models: (THREE.Group | undefined)[] = [],
  riders?: THREE.Group,
) {
  return models.some((scene) => scene !== undefined)
    ? models.map((scene) =>
        scene
          ? createAmbientVehicleMesh(scene, count, riders)
          : createAmbientMesh(kind, count),
      )
    : [createAmbientMesh(kind, count)];
}

export function disposeAmbientFleet(
  fleet: ReturnType<typeof createAmbientFleet>,
) {
  for (const { mesh, geometry, material } of fleet) {
    mesh.dispose();
    geometry.dispose();
    material.dispose();
  }
}
