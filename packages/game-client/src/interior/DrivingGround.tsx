import { DRIVING_GROUND } from "@avoria/game-config";
import type { GameBridge } from "../bridge";
import { DrivingCourseMarks } from "./DrivingCourseMarks";
import { useRoomDoor } from "./shell";

export function DrivingGround({ bridge }: { bridge: GameBridge }) {
  const { code, w, d, door } = DRIVING_GROUND;
  useRoomDoor(bridge, code);
  return (
    <>
      <color attach="background" args={["#abc3cb"]} />
      <hemisphereLight args={["#fff3db", "#71846d", 2.5]} />
      <directionalLight position={[-10, 24, 12]} intensity={2} />
      <mesh rotation-x={-Math.PI / 2} position={[w / 2, -0.035, d / 2]}>
        <planeGeometry args={[w + 60, d + 60]} />
        <meshStandardMaterial color="#7e9766" />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[w / 2, 0, d / 2]}>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial color="#464d4b" />
      </mesh>
      <mesh position={[door.x, 2.9, door.y]}>
        <boxGeometry args={[5.6, 0.66, 0.45]} />
        <meshStandardMaterial color="#e4a33f" />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[door.x + side * 2.55, 1.45, door.y]}>
          <boxGeometry args={[0.38, 2.9, 0.45]} />
          <meshStandardMaterial color="#fff0c8" />
        </mesh>
      ))}
      <DrivingCourseMarks bridge={bridge} />
    </>
  );
}
