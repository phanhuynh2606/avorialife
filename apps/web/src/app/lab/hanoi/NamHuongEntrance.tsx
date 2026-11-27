import { DINH_NAM_HUONG_POSE } from "@avoria/game-client";
import { HANOI_SURFACE } from "@avoria/game-config";
import { NAM_HUONG_VISITOR_ENTRY } from "./hanoi-planning";

const { pathJoin, gate, landing } = NAM_HUONG_VISITOR_ENTRY;
const GATE_YAW = Math.atan2(pathJoin.x - gate.x, pathJoin.y - gate.y);
const PAVING_LENGTH = Math.hypot(
  pathJoin.x - landing.x,
  pathJoin.y - landing.y,
);
const WOOD = "#813b2a";
const STONE = "#9c978c";
const DOOR_X = -3.6;

export function NamHuongEntrance() {
  return (
    <group name="nam-huong-visitor-entrance">
      <group
        position={[
          (pathJoin.x + landing.x) / 2,
          HANOI_SURFACE.footway - 0.005,
          (pathJoin.y + landing.y) / 2,
        ]}
        rotation-y={GATE_YAW}
      >
        <mesh rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[1.9, PAVING_LENGTH + 0.35]} />
          <meshStandardMaterial color="#b9ad95" roughness={0.94} />
        </mesh>
      </group>
      <group
        position={[gate.x, HANOI_SURFACE.ground, gate.y]}
        rotation-y={GATE_YAW}
      >
        {[-0.9, 0.9].map((x) => (
          <group key={x} position-x={x}>
            <mesh position-y={0.1} castShadow>
              <boxGeometry args={[0.32, 0.2, 0.32]} />
              <meshStandardMaterial color={STONE} />
            </mesh>
            <mesh position-y={1.2} castShadow>
              <boxGeometry args={[0.2, 2.2, 0.2]} />
              <meshStandardMaterial color={WOOD} />
            </mesh>
          </group>
        ))}
        <mesh position-y={2.29} castShadow>
          <boxGeometry args={[2.18, 0.25, 0.42]} />
          <meshStandardMaterial color={WOOD} />
        </mesh>
        <mesh position-y={2.44} castShadow>
          <boxGeometry args={[2.32, 0.1, 0.59]} />
          <meshStandardMaterial color="#553126" />
        </mesh>
      </group>
      <group
        position={[
          DINH_NAM_HUONG_POSE.x,
          HANOI_SURFACE.ground,
          DINH_NAM_HUONG_POSE.y,
        ]}
        rotation-y={DINH_NAM_HUONG_POSE.rotY}
      >
        {[0.21, 0.39, 0.57, 0.75, 0.93].map((height, index) => (
          <mesh
            key={height}
            position={[DOOR_X, height / 2, -6.57 + index * 0.235]}
            receiveShadow
          >
            <boxGeometry args={[1.55, height, 0.25]} />
            <meshStandardMaterial color={STONE} />
          </mesh>
        ))}
        <mesh position={[DOOR_X, 2.04, -4.74]} castShadow>
          <boxGeometry args={[1.52, 2.18, 0.08]} />
          <meshStandardMaterial color={WOOD} />
        </mesh>
        {[-0.33, 0.33].map((x) => (
          <mesh key={x} position={[DOOR_X + x, 2.04, -4.791]}>
            <boxGeometry args={[0.58, 1.92, 0.025]} />
            <meshStandardMaterial color="#4d2920" />
          </mesh>
        ))}
      </group>
    </group>
  );
}
