import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Group, Object3D, Vector3 } from "three/webgpu";
import { vehicleKindOf, vehicleRiderSeat } from "./vehicles";
import { SHIPPER_ORANGE_BOX, SHIPPER_TIER_STYLES, type VehicleCode } from "@avoria/game-config";

const CRAB_RED = "#d64c32";
const CRAB_ORANGE = "#f7824e";

export function ShipperUniform({ avatar, helmetOnly = false, careerTier = 0 }: { avatar: Object3D; helmetOnly?: boolean; careerTier?: number }) {
  const color = SHIPPER_TIER_STYLES[careerTier - 1]?.color;
  const helmet = useRef<Group>(null);
  const bib = useRef<Group>(null);
  const marker = useMemo(() => new Vector3(), []);
  const { head, chest } = useMemo(() => {
    let head: Object3D | undefined;
    let chest: Object3D | undefined;
    avatar.traverse((bone) => {
      if (/^(?:mixamorig:?)?Head$/.test(bone.name)) head = bone;
      if (/^(?:mixamorig:?)?Spine2$/.test(bone.name)) chest = bone;
    });
    return { head, chest };
  }, [avatar]);

  useFrame(() => {
    if (head && helmet.current?.parent) {
      helmet.current.visible = head.scale.x > 0.01;
      helmet.current.position.copy(
        helmet.current.parent.worldToLocal(head.getWorldPosition(marker)),
      );
    }
    if (chest && bib.current?.parent) {
      bib.current.position.copy(
        bib.current.parent.worldToLocal(chest.getWorldPosition(marker)),
      );
    }
  });

  // shortcut: mũ và yếm theo xương; thay khi có bộ đồng phục rig sẵn cho các dáng người.
  return (
    <>
      {head && (
        <group ref={helmet}>
          <mesh position={[0, 0.13, 0.02]} scale={[1, 0.77, 1.18]} castShadow>
            <sphereGeometry
              args={[0.17, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]}
            />
            <meshStandardMaterial color={color ?? CRAB_RED} roughness={0.65} />
          </mesh>
        </group>
      )}
      {!helmetOnly && chest && (
        <group ref={bib}>
          <mesh position={[0, 0, 0.12]} castShadow>
            <boxGeometry args={[0.26, 0.24, 0.037]} />
            <meshStandardMaterial color={color ?? CRAB_ORANGE} roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.04, 0.142]}>
            <boxGeometry args={[0.16, 0.035, 0.007]} />
            <meshStandardMaterial color="#ffe2aa" roughness={0.85} />
          </mesh>
        </group>
      )}
    </>
  );
}

export function ShipperCargoBox({ vehicle, skin, careerTier = 0 }: { vehicle: VehicleCode; skin?: string | null; careerTier?: number }) {
  if (vehicleKindOf(vehicle) === "car") return null;
  const seat = vehicleRiderSeat(vehicle);
  const color = SHIPPER_TIER_STYLES[careerTier - 1]?.color;
  // shortcut: thùng hộp chung cho xe hai bánh; chỉnh ngàm theo từng mẫu khi có asset.
  return (
    <group position={[0, 1.04 + seat.y, seat.z - 0.55]}>
      <mesh castShadow>
        <boxGeometry args={[0.46, 0.36, 0.38]} />
        <meshStandardMaterial color={color ?? (skin === SHIPPER_ORANGE_BOX.code ? CRAB_ORANGE : CRAB_RED)} roughness={0.8} />
      </mesh>
      <mesh position-y={0.185}>
        <boxGeometry args={[0.47, 0.055, 0.39]} />
        <meshStandardMaterial color={CRAB_ORANGE} roughness={0.75} />
      </mesh>
    </group>
  );
}
