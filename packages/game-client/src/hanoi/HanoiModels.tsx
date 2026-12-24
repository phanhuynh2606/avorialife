import { HANOI_MODELS } from "@avoria/assets-manifest";
import {
  DAC_NGUYET_LAU,
  HANOI_LANDMARK_POSE,
  NGOC_SON,
  THE_HUC,
  TURTLE_TOWER,
} from "@avoria/game-config";
import { useGLTF } from "@react-three/drei";
import { float, floor, fract, hash, materialColor, mx_noise_float, positionWorld, smoothstep, vec3 } from "three/tsl";
import { attachKtx2 } from "../gltf-ktx2";
import { TOWER_SCALE, turtleTowerMaterial } from "./lake";
import { Tree } from "../trees";
import { useDispose } from "../hooks/use-dispose";
import { useDisposeMeshes } from "../hooks/use-dispose-meshes";
import { disposeModelObjects } from "../dispose-model-objects";
import { memo, Suspense, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three/webgpu";
import {
  CITY_PROPS,
  POLYFORK_APARTMENTS,
  POLYFORK_BINS,
  POLYFORK_CORNER_SHOPS,
  POLYFORK_FRENCH_VILLAS,
  POLYFORK_MOPEDS,
  POLYFORK_RESTAURANTS,
  POLYFORK_THREE_STOREY_SHOPS,
  POLYFORK_WALKUPS,
  type PolyforkPlacement as PolyforkPose,
} from "./city-prop-placements";

interface LandmarkProps {
  name: keyof typeof HANOI_MODELS;
  position: [number, number, number];
  size: [number, number, number] | number;
  rotationY?: number;
  sourceRotationX?: number;
  groundNode?: string;
  night?: number;
}

/** Gỗ sơn son của Cầu Thê Húc: màu loang nhẹ theo thớ, sàn có khe ván; model gốc chỉ có một màu phẳng. */
function paintedTimber(source: THREE.MeshStandardMaterial, deck: boolean) {
  const material = new THREE.MeshStandardNodeMaterial();
  material.copy(source as unknown as THREE.MeshStandardNodeMaterial);
  const along = positionWorld.x.mul(BRIDGE_DX / BRIDGE_LENGTH).add(positionWorld.z.mul(BRIDGE_DZ / BRIDGE_LENGTH));
  const across = positionWorld.x.mul(-BRIDGE_DZ / BRIDGE_LENGTH).add(positionWorld.z.mul(BRIDGE_DX / BRIDGE_LENGTH));
  const wear = mx_noise_float(positionWorld.mul(1.3)).mul(0.16);
  const grain = mx_noise_float(deck ? vec3(along.mul(5), across.mul(1.2), 0) : positionWorld.mul(vec3(9, 1.6, 9))).mul(0.09);
  const plank = along.div(0.26);
  const seam = deck ? smoothstep(0.02, 0.09, fract(plank)).mul(0.45).add(0.55) : float(1);
  const board = deck ? hash(floor(plank)).mul(0.24).sub(0.12) : float(0);
  const tone = float(1).add(wear).add(grain).add(board).mul(seam);
  material.colorNode = materialColor.rgb.mul(tone);
  // Lan can sơn bóng hơn sàn mòn nên bắt được ánh trời.
  material.roughnessNode = float(deck ? 0.85 : 0.76).sub(wear);
  return material as unknown as THREE.MeshStandardMaterial;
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
  night,
}: LandmarkProps) {
  const { scene } = useGLTF(HANOI_MODELS[name], false, true, attachKtx2);
  const lit = night !== undefined;
  const { model, lamps } = useMemo(() => {
    const lamps = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
    const clone = scene.clone(true);
    clone.rotateX(sourceRotationX);
    clone.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.userData.camBlock = true;
      const source = o.material;
      if (!lit || !(source instanceof THREE.MeshStandardMaterial)) return;
      let lamp = lamps.get(source);
      if (!lamp) {
        lamp = name === "cau_the_huc" ? paintedTimber(source, o.name === groundNode) : source.clone();
        lamp.emissiveMap = source.map;
        lamp.emissive.copy(source.color).multiply(new THREE.Color("#ffb779"));
        // Sàn cầu phản sáng yếu hơn lan can sơn đỏ. Không phủ sáng toàn bộ ván lát.
        if (o.name === groundNode) lamp.emissive.multiplyScalar(0.18);
        lamps.set(source, lamp);
      }
      o.material = lamp;
    });
    return { model: clone, lamps };
  }, [name, scene, sourceRotationX, lit, groundNode]);
  useLayoutEffect(() => {
    lamps.forEach((lamp) => lamp.emissiveIntensity = (night ?? 0) * (groundNode ? 0.42 : 0.55));
  }, [lamps, night, groundNode]);
  useDispose(lamps, (copies) => copies.forEach((lamp) => lamp.dispose()));
  useDispose(model, disposeModelObjects);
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
const BRIDGE_LENGTH = Math.hypot(BRIDGE_DX, BRIDGE_DZ);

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
  useDisposeMeshes(() => refs.current);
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

/** Tháp Rùa có vật liệu đá riêng, kèm vài cây nhỏ trên gò như ngoài đời. */
function TurtleTower({ night }: { night: number }) {
  const { scene } = useGLTF(HANOI_MODELS.thap_rua, false, true, attachKtx2);
  const stone = useMemo(turtleTowerMaterial, []);
  useDispose(stone, ({ material }) => material.dispose());
  stone.night.value = night;
  const { model, fit, base } = useMemo(() => {
    const model = scene.clone(true);
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.material = stone.material;
      o.castShadow = o.receiveShadow = true;
      o.userData.camBlock = true;
    });
    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
    return {
      model,
      fit: [5.7 * TOWER_SCALE / size.x, 6.5 * TOWER_SCALE / size.y, 6.7 * TOWER_SCALE / size.z] as const,
      base: [-center.x, -bounds.min.y, -center.z] as const,
    };
  }, [scene, stone]);
  return (
    <group name="hanoi:thap_rua" position={[TURTLE_TOWER.x, 0.33, TURTLE_TOWER.y]}>
      <group scale={fit}><group position={base}><primitive object={model} dispose={null} /></group></group>
      {ISLET_TREES.map(([kind, x, z, scale]) => (
        <Tree key={`${x}`} kind={kind} position={[x, -0.05, z]} rotationY={x * 2} scale={scale} />
      ))}
    </group>
  );
}
// Cây đứng lệch hai góc gò, chừa mặt tháp nhìn từ bờ Tây và bờ Đông.
const ISLET_TREES = [
  ["locvung", 6.6, -7.4, 0.62],
  ["sau", -7.2, 6.9, 0.55],
  ["longan", 8.2, 5.4, 0.42],
] as const;

/** Model trang trí tải độc lập, tránh trì hoãn các lớp dựng bằng code. */
export const HanoiModels = memo(function HanoiModels({ night }: { night: number }) {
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
      <Suspense fallback={null}><TurtleTower night={night} /></Suspense>
      <Landmark
        name="den_ngoc_son" night={night}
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
        name="dac_nguyet_lau" night={night}
        position={[DAC_NGUYET_LAU.x, 0.055, DAC_NGUYET_LAU.y]}
        size={[8.5, 7, 4.8]}
        rotationY={DAC_NGUYET_LAU.rotY}
      />
      <Landmark
        name="cau_the_huc" night={night}
        position={[
          (THE_HUC.island.x + THE_HUC.shore.x) / 2,
          0.055,
          (THE_HUC.island.y + THE_HUC.shore.y) / 2,
        ]}
        size={[BRIDGE_LENGTH, 5.394, 6.8]}
        rotationY={-Math.atan2(BRIDGE_DZ, BRIDGE_DX)}
        sourceRotationX={-Math.PI / 2}
        groundNode="deck_geometry"
      />
      <PolyforkCityAccents />
    </>
  );
});
