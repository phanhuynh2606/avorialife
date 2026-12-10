import { Html } from "@react-three/drei";
import { INTERIORS, HANG_HANH, HANG_HANH_ORIGIN } from "@avoria/game-config";
import { RemotePlayers } from "../../RemotePlayers";
import type { GameBridge } from "../../bridge";
import { useRoomDoor } from "../../interior/shell";
import { HangHanhScene } from "./HangHanhScene";
import { hangHanhFloor } from "./environment";

interface HangHanhDistrictProps {
  bridge: GameBridge;
  hour: number;
  shadowSize: number;
  onReady?: () => void;
  externalSun?: boolean;
}

const EXIT = INTERIORS[HANG_HANH]!.door;

export function HangHanhDistrict({
  bridge,
  hour,
  shadowSize,
  onReady,
  externalSun,
}: HangHanhDistrictProps) {
  useRoomDoor(bridge, HANG_HANH, hangHanhFloor);

  return (
    <>
      <HangHanhScene
        hour={hour}
        offset={HANG_HANH_ORIGIN}
        shadowSize={shadowSize}
        onReady={onReady}
        externalSun={externalSun}
      />
      <RemotePlayers bridge={bridge} outdoors />
      <group position={[EXIT.x, hangHanhFloor(EXIT.x, EXIT.y) + 0.01, EXIT.y]}>
        <Html
          center
          position-y={2.2}
          className="sr-prompt"
          style={{ pointerEvents: "none", whiteSpace: "nowrap" }}
        >
          Quay lại phố Hà Nội
        </Html>
        <mesh rotation-x={-Math.PI / 2}>
          <ringGeometry args={[EXIT.r - 0.08, EXIT.r, 40]} />
          <meshBasicMaterial color="#f2ce81" toneMapped={false} />
        </mesh>
      </group>
    </>
  );
}
