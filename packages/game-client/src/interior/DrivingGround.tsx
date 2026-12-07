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
      {[0.3, w - 0.3].map((x) => (
        <mesh key={x} rotation-x={-Math.PI / 2} position={[x, 0.018, d / 2]}>
          <planeGeometry args={[0.16, d - 0.6]} />
          <meshBasicMaterial color="#dad3ac" />
        </mesh>
      ))}
      <mesh rotation-x={-Math.PI / 2} position={[door.x, 0.025, door.y]}>
        <ringGeometry args={[door.r - 0.12, door.r, 32]} />
        <meshBasicMaterial color="#a7e8ba" />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[door.x + side * 3, 0.25, door.y]}>
          <boxGeometry args={[0.35, 0.5, 0.4]} />
          <meshBasicMaterial color="#e4a33f" />
        </mesh>
      ))}
      <DrivingCourseMarks bridge={bridge} />
    </>
  );
}
