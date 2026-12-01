import { HANOI_MODELS } from "@avoria/assets-manifest";
import {
  DAC_NGUYET_LAU,
  HANOI_LANDMARK_POSE,
  HANOI_SURFACE,
  NGOC_SON,
  THE_HUC,
  TURTLE_TOWER,
} from "@avoria/game-config";
import { useGLTF } from "@react-three/drei";
import { attachKtx2 } from "../gltf-ktx2";
import { memo, Suspense, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three/webgpu";
import { CITY_PROPS } from "./city-prop-placements";

interface LandmarkProps {
  name: keyof typeof HANOI_MODELS;
  position: [number, number, number];
  size: [number, number, number] | number;
  rotationY?: number;
  sourceRotationX?: number;
  groundNode?: string;
}

function Landmark(props: LandmarkProps) {
  return (
    <Suspense fallback={null}>
      <LandmarkModel {...props} />
    </Suspense>
  );
}

function LandmarkModel({
  name,
  position,
  size,
  rotationY = 0,
  sourceRotationX = 0,
  groundNode,
}: LandmarkProps) {
  const { scene } = useGLTF(HANOI_MODELS[name], false, true, attachKtx2);
  const model = useMemo(() => {
    const clone = scene.clone(true);
    clone.rotateX(sourceRotationX);
    clone.traverse((o) => {
      if (o instanceof THREE.Mesh) o.userData.camBlock = true;
    });
    return clone;
  }, [scene, sourceRotationX]);
  const bounds = useMemo(() => new THREE.Box3().setFromObject(model), [model]);
  const ground = useMemo(() => {
    const node = groundNode ? model.getObjectByName(groundNode) : model;
    return new THREE.Box3().setFromObject(node ?? model).min.y;
  }, [model, groundNode]);
  const dimensions = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const scale: [number, number, number] =
    typeof size === "number"
      ? [
          size / Math.max(dimensions.x, 1e-4),
          size / Math.max(dimensions.x, 1e-4),
          size / Math.max(dimensions.x, 1e-4),
        ]
      : [
          size[0] / dimensions.x,
          size[1] / dimensions.y,
          size[2] / dimensions.z,
        ];
  return (
    <group name={`hanoi:${name}`} position={position} rotation-y={rotationY}>
      <group scale={scale}>
        <group position={[-center.x, -ground, -center.z]}>
          <primitive object={model} dispose={null} />
        </group>
      </group>
    </group>
  );
}

const BRIDGE_DX = THE_HUC.shore.x - THE_HUC.island.x;
const BRIDGE_DZ = THE_HUC.shore.y - THE_HUC.island.y;

type PolyforkPose = readonly [x: number, y: number, z: number, rotY: number];

interface PolyforkPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  localMatrix: THREE.Matrix4;
}

/** Vẽ hàng loạt bản sao 1 model Polyfork bằng InstancedMesh (1 draw call / mesh part), bật MeshoptDecoder nội bộ. */
interface InstancedPolyforkProps {
  url: string;
  instances: readonly PolyforkPose[];
  hideNodes?: readonly string[];
}

function InstancedPolyfork(props: InstancedPolyforkProps) {
  return (
    <Suspense fallback={null}>
      <InstancedPolyforkModel {...props} />
    </Suspense>
  );
}

const InstancedPolyforkModel = memo(function InstancedPolyforkModel({
  url,
  instances,
  hideNodes,
}: InstancedPolyforkProps) {
  const { scene } = useGLTF(url, false, true, attachKtx2);
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const parts = useMemo<PolyforkPart[]>(() => {
    scene.updateMatrixWorld(true);
    const rootInv = scene.matrixWorld.clone().invert();
    const skip = hideNodes ? new Set(hideNodes) : null;
    const isHidden = (obj: THREE.Object3D): boolean => {
      if (!skip) return false;
      for (let cur: THREE.Object3D | null = obj; cur; cur = cur.parent) {
        if (skip.has(cur.name)) return true;
      }
      return false;
    };
    const out: PolyforkPart[] = [];
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh && !isHidden(o)) {
        out.push({
          geometry: o.geometry,
          material: o.material,
          localMatrix: rootInv.clone().multiply(o.matrixWorld),
        });
      }
    });
    return out;
  }, [scene, hideNodes]);

  useLayoutEffect(() => {
    const world = new THREE.Matrix4();
    const pose = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    parts.forEach((part, partIdx) => {
      const mesh = refs.current[partIdx];
      if (!mesh) return;
      mesh.userData.camBlock = true;
      instances.forEach(([x, y, z, rotY], i) => {
        pose.compose(pos.set(x, y, z), quat.setFromAxisAngle(up, rotY), one);
        world.multiplyMatrices(pose, part.localMatrix);
        mesh.setMatrixAt(i, world);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    });
  }, [parts, instances]);

  if (!instances.length) return null;
  return (
    <>
      {parts.map((part, i) => (
        <instancedMesh
          key={i}
          ref={(m) => {
            refs.current[i] = m;
          }}
          args={[part.geometry, part.material, instances.length]}
          dispose={null}
          castShadow
          receiveShadow
        />
      ))}
    </>
  );
});

const WALKUP_HIDE = [
  "fire-escape",
  "fire-escape-iron",
  "drop-ladder",
  "drop-ladder-iron",
] as const;

// Vị trí đã kiểm chứng hình học trên HANOI_MAP: không đè nhà OSM, không lấn lòng đường/mặt hồ, chừa sạch NPC & lối đi.
const POLYFORK_MOPEDS: readonly PolyforkPose[] = [
  [-114, HANOI_SURFACE.sidewalk, 122.4, 1.4],
  [-74, HANOI_SURFACE.sidewalk, 114.8, -1.6],
  [268.5, HANOI_SURFACE.sidewalk, 244.5, -0.35],
  [221, HANOI_SURFACE.sidewalk, 328.5, 1.36],
  [348, HANOI_SURFACE.sidewalk, 145, -1.4],
  [-27, HANOI_SURFACE.sidewalk, 349, -0.31],
];

const POLYFORK_BINS: readonly PolyforkPose[] = [
  [-107, HANOI_SURFACE.sidewalk, 121.5, 0.2],
  [-118, HANOI_SURFACE.sidewalk, 123.5, 0.1],
  [-92, HANOI_SURFACE.sidewalk, 118, 0.2],
  [48, HANOI_SURFACE.footway, -14, 1.5],
  [51.5, HANOI_SURFACE.footway, 38, 1.4],
  [116, HANOI_SURFACE.footway, 246, 0],
  [192, HANOI_SURFACE.footway, 256, -0.3],
  [238, HANOI_SURFACE.footway, 168, -1.6],
];

const POLYFORK_BENCHES: readonly PolyforkPose[] = [
  [148, HANOI_SURFACE.footway, 252, 0.1],
  [184, HANOI_SURFACE.footway, 266, -0.25],
  [388.5, HANOI_SURFACE.greenery, 69.5, 0.25],
  [388.5, HANOI_SURFACE.greenery, 106.5, -0.25],
];

// Vòng ngoài Khu 4 & Khu 5 (Tràng Tiền – Lý Thái Tổ – Ngô Quyền – Lê Thạch – Đinh Lễ – Hàng Bài):
// vẽ bằng InstancedMesh để đường chân trời đầy đặn mà giữ draw calls gọn.
const POLYFORK_FRENCH_VILLAS: readonly PolyforkPose[] = [
  [375, HANOI_SURFACE.ground, 130, 2.99],
  [275, HANOI_SURFACE.ground, 125, -1.73],
  [440, HANOI_SURFACE.ground, 290, 1.28],
];

const POLYFORK_WALKUPS: readonly PolyforkPose[] = [
  [465, HANOI_SURFACE.ground, 220, 1.28],
  [500, HANOI_SURFACE.ground, 10, -1.28],
  [500, HANOI_SURFACE.ground, -95, -0.09],
];

const POLYFORK_APARTMENTS: readonly PolyforkPose[] = [
  [465, HANOI_SURFACE.ground, 370, -0.29],
  [395, HANOI_SURFACE.ground, 415, 1.46],
  [225, HANOI_SURFACE.ground, 415, -1.78],
  [470, HANOI_SURFACE.ground, 160, 1.32],
];

const POLYFORK_RESTAURANTS: readonly PolyforkPose[] = [
  [455, HANOI_SURFACE.ground, 250, 1.28],
  [345, HANOI_SURFACE.ground, 255, -0.35],
  [450, HANOI_SURFACE.ground, 155, 2.99],
];

const POLYFORK_CORNER_SHOPS: readonly PolyforkPose[] = [
  [430, HANOI_SURFACE.ground, 410, -1.86],
  [390, HANOI_SURFACE.ground, 285, -0.35],
  [475, HANOI_SURFACE.ground, -90, 0.08],
  [260, HANOI_SURFACE.ground, 220, -1.7],
];

const POLYFORK_THREE_STOREY_SHOPS: readonly PolyforkPose[] = [
  [435, HANOI_SURFACE.ground, 275, 1.28],
  [440, HANOI_SURFACE.ground, 255, 1.28],
  [385, HANOI_SURFACE.ground, 265, -0.35],
  [285, HANOI_SURFACE.ground, 160, -1.73],
];

const PolyforkCityAccents = memo(function PolyforkCityAccents() {
  return (
    <>
      <InstancedPolyfork
        url={HANOI_MODELS.polyfork_moped}
        instances={POLYFORK_MOPEDS}
      />
      <InstancedPolyfork
        url={HANOI_MODELS.polyfork_litter_bin}
        instances={POLYFORK_BINS}
      />
      <InstancedPolyfork
        url={HANOI_MODELS.polyfork_promenade_bench}
        instances={POLYFORK_BENCHES}
      />
      <InstancedPolyfork
        url={HANOI_MODELS.polyfork_french_villa}
        instances={POLYFORK_FRENCH_VILLAS}
      />
      <InstancedPolyfork
        url={HANOI_MODELS.polyfork_walkup}
        instances={POLYFORK_WALKUPS}
        hideNodes={WALKUP_HIDE}
      />
      <InstancedPolyfork
        url={HANOI_MODELS.polyfork_apartment_block}
        instances={POLYFORK_APARTMENTS}
      />
      <InstancedPolyfork
        url={HANOI_MODELS.polyfork_restaurant_cafe}
        instances={POLYFORK_RESTAURANTS}
      />
      <InstancedPolyfork
        url={HANOI_MODELS.polyfork_corner_shophouse}
        instances={POLYFORK_CORNER_SHOPS}
      />
      <InstancedPolyfork
        url={HANOI_MODELS.polyfork_three_storey_shophouse}
        instances={POLYFORK_THREE_STOREY_SHOPS}
      />
    </>
  );
});

/** Model trang trí tải độc lập, tránh trì hoãn các lớp dựng bằng code. */
export const HanoiModels = memo(function HanoiModels() {
  return (
    <>
      {CITY_PROPS.map((prop, index) => (
        <Landmark
          key={`${prop.name}-${index}`}
          name={prop.name}
          position={prop.position}
          size={prop.size}
          rotationY={prop.rotationY}
        />
      ))}
      <Landmark
        name="thap_rua"
        position={[TURTLE_TOWER.x, 0.33, TURTLE_TOWER.y]}
        size={[5.7, 6.5, 6.7]}
      />
      <Landmark
        name="den_ngoc_son"
        position={[NGOC_SON.x, 0.055, NGOC_SON.y]}
        size={[19, 6.2, 19.2]}
      />
      <Landmark
        name="dinh_tran_ba"
        position={[HANOI_LANDMARK_POSE.dinhTranBa.x, HANOI_LANDMARK_POSE.dinhTranBa.base, HANOI_LANDMARK_POSE.dinhTranBa.y]}
        rotationY={HANOI_LANDMARK_POSE.dinhTranBa.rotY}
        size={[8.4, 6.4, 8.3]}
      />
      <Landmark
        name="dac_nguyet_lau"
        position={[DAC_NGUYET_LAU.x, 0.055, DAC_NGUYET_LAU.y]}
        size={[8.5, 7, 4.8]}
        rotationY={DAC_NGUYET_LAU.rotY}
      />
      <Landmark
        name="cau_the_huc"
        position={[
          (THE_HUC.island.x + THE_HUC.shore.x) / 2,
          0.055,
          (THE_HUC.island.y + THE_HUC.shore.y) / 2,
        ]}
        size={[Math.hypot(BRIDGE_DX, BRIDGE_DZ), 5.394, 6.8]}
        rotationY={-Math.atan2(BRIDGE_DZ, BRIDGE_DX)}
        sourceRotationX={-Math.PI / 2}
        groundNode="deck_geometry"
      />
      <PolyforkCityAccents />
    </>
  );
});
