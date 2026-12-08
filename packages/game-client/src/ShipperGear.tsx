import { Suspense, useLayoutEffect, useMemo, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Mesh, MeshStandardMaterial, Quaternion, SkinnedMesh, Vector3, type Group, type Object3D } from "three/webgpu";
import { SHIPPER_CARGO_MODEL, SHIPPER_HELMET_MODEL } from "@avoria/assets-manifest";
import { SHIPPER_ORANGE_BOX, SHIPPER_TIER_STYLES, type VehicleCode } from "@avoria/game-config";
import { useDispose } from "./hooks/use-dispose";

const CRAB_RED = "#d64c32";
const CRAB_ORANGE = "#f7824e";
const TINT_MATERIAL = "MAT_CrabTint";
const HEAD_BONE = /^(?:mixamorig:?)?Head$/;
const CHEST_BONE = /^(?:mixamorig:?)?Spine2$/;

// Mặt baga trong hệ tọa độ VehicleMesh, đo từ đáy bánh (+Z là đầu xe).
const CARGO_MOUNTS: Partial<Record<VehicleCode, [number, number, number]>> = {
  bicycle: [0, 0.65, -0.53],
  motorbike: [0, 0.83, -0.735],
  ebike: [0, 0.73, -0.80],
  scooter_ev: [0, 0.91, -0.74],
  adventure: [0, 1.02, -0.81],
};

if (typeof window !== "undefined") {
  useGLTF.preload(SHIPPER_CARGO_MODEL);
  useGLTF.preload(SHIPPER_HELMET_MODEL);
}

interface ShipperGearModelProps {
  url: string;
  color: string;
}

function ShipperGearModel({ url, color }: ShipperGearModelProps) {
  const { scene } = useGLTF(url);
  const { model, tint } = useMemo(() => {
    const model = scene.clone();
    const tint = new Map<MeshStandardMaterial, MeshStandardMaterial>();
    model.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      object.castShadow = true;
      const source = object.material;
      if (!(source instanceof MeshStandardMaterial) || source.name !== TINT_MATERIAL) return;
      let material = tint.get(source);
      if (!material) {
        material = source.clone();
        tint.set(source, material);
      }
      object.material = material;
    });
    return { model, tint };
  }, [scene]);

  useLayoutEffect(() => {
    for (const material of tint.values()) material.color.set(color);
  }, [color, tint]);

  useDispose(tint, (materials) => {
    for (const material of materials.values()) material.dispose();
  });

  return <primitive object={model} />;
}

interface ShipperUniformProps {
  avatar: Object3D;
  helmetOnly?: boolean;
  careerTier?: number;
}

function followBone(group: Group | null, joint: Object3D | undefined, inverse: Quaternion | undefined, position: Vector3, rotation: Quaternion) {
  const parent = group?.parent;
  if (!group || !joint || !parent) return;
  group.position.copy(parent.worldToLocal(joint.getWorldPosition(position)));
  if (inverse) {
    // Bỏ trục bind pose của Mixamo để phụ kiện hướng theo xương khi quay hoặc cúi.
    parent.getWorldQuaternion(group.quaternion).invert();
    group.quaternion.multiply(joint.getWorldQuaternion(rotation)).multiply(inverse);
  }
}

export function ShipperUniform({ avatar, helmetOnly = false, careerTier = 0 }: ShipperUniformProps) {
  const color = SHIPPER_TIER_STYLES[careerTier - 1]?.color;
  const helmet = useRef<Group>(null);
  const bib = useRef<Group>(null);
  const marker = useMemo(() => new Vector3(), []);
  const rotation = useMemo(() => new Quaternion(), []);
  const { head, chest, headBindInverse } = useMemo(() => {
    let head: Object3D | undefined;
    let chest: Object3D | undefined;
    let skin: SkinnedMesh | undefined;
    avatar.traverse((object) => {
      if (HEAD_BONE.test(object.name)) head = object;
      if (CHEST_BONE.test(object.name)) chest = object;
      if (!skin && object instanceof SkinnedMesh && object.skeleton.bones.some((joint) => HEAD_BONE.test(joint.name))) {
        skin = object;
      }
    });
    const index = skin?.skeleton.bones.findIndex((bone) => bone === head) ?? -1;
    const inverse = skin?.skeleton.boneInverses[index];
    const headBindInverse = inverse && new Quaternion().setFromRotationMatrix(inverse.clone().extractRotation(inverse));
    return { head, chest, headBindInverse };
  }, [avatar]);

  useFrame(() => {
    if (head && helmet.current) helmet.current.visible = head.scale.x > 0.01;
    followBone(helmet.current, head, headBindInverse, marker, rotation);
    followBone(bib.current, chest, undefined, marker, rotation);
  });

  return (
    <>
      {head && (
        <group ref={helmet} visible={false}>
          <Suspense fallback={null}>
            <ShipperGearModel url={SHIPPER_HELMET_MODEL} color={color ?? CRAB_RED} />
          </Suspense>
        </group>
      )}
      {!helmetOnly && chest && (
        <group ref={bib}>
          <mesh position={[0, -0.15, 0.082]} castShadow>
            <boxGeometry args={[0.23, 0.18, 0.012]} />
            <meshStandardMaterial color={color ?? CRAB_ORANGE} roughness={0.85} />
          </mesh>
          <mesh position={[0, -0.11, 0.089]}>
            <boxGeometry args={[0.14, 0.035, 0.004]} />
            <meshStandardMaterial color="#ffe2aa" roughness={0.85} />
          </mesh>
        </group>
      )}
    </>
  );
}

interface ShipperCargoBoxProps {
  vehicle: VehicleCode;
  skin?: string | null;
  careerTier?: number;
}

export function ShipperCargoBox({ vehicle, skin, careerTier = 0 }: ShipperCargoBoxProps) {
  const position = CARGO_MOUNTS[vehicle];
  if (!position) return null;
  const color = SHIPPER_TIER_STYLES[careerTier - 1]?.color ?? (skin === SHIPPER_ORANGE_BOX.code ? CRAB_ORANGE : CRAB_RED);
  return (
    <group position={position}>
      <Suspense fallback={null}>
        <ShipperGearModel url={SHIPPER_CARGO_MODEL} color={color} />
      </Suspense>
    </group>
  );
}
