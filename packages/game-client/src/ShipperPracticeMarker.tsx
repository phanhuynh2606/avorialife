import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { RingGeometry } from "three/webgpu";
import { SHIPPER_PRACTICE_PARK } from "@avoria/game-config";
import { citySurfaceHeight } from "./city-surface";
import { usePlayerPos } from "./hooks/use-player-pos";

const SEGMENTS = 48;

export function ShipperPracticeMarker({
  holdSeconds,
  maxSpeed,
}: {
  holdSeconds: number;
  maxSpeed: number;
}) {
  const fill = useRef<RingGeometry>(null);
  const pos = usePlayerPos();
  const previous = useRef({ x: pos.x, y: pos.z });
  const held = useRef(0);
  const park = SHIPPER_PRACTICE_PARK;
  // Vòng phản hồi chuyển động tại máy người chơi; nút xác nhận đọc mẫu realtime.
  useFrame((_, dt) => {
    const last = previous.current;
    const distance = Math.hypot(pos.x - last.x, pos.z - last.y);
    last.x = pos.x;
    last.y = pos.z;
    const inside = Math.hypot(pos.x - park.x, pos.z - park.y) <= park.radius;
    held.current =
      inside && distance <= maxSpeed * dt
        ? held.current + Math.min(dt, 0.08)
        : 0;
    const segments = Math.min(
      SEGMENTS,
      Math.floor((SEGMENTS * held.current) / holdSeconds),
    );
    fill.current?.setDrawRange(0, segments * 6);
  });
  return (
    <group
      position={[park.x, citySurfaceHeight(park.x, park.y) + 0.024, park.y]}
    >
      <mesh rotation-x={-Math.PI / 2}>
        <ringGeometry args={[park.radius - 0.13, park.radius, SEGMENTS]} />
        <meshBasicMaterial
          color="#f0b857"
          transparent
          opacity={0.65}
          depthWrite={false}
        />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.008}>
        <ringGeometry
          ref={fill}
          drawRange={{ start: 0, count: 0 }}
          args={[park.radius - 0.25, park.radius, SEGMENTS]}
        />
        <meshBasicMaterial color="#65e39a" />
      </mesh>
      <mesh position={[park.radius, 0.35, 0]}>
        <coneGeometry args={[0.18, 0.7, 12]} />
        <meshStandardMaterial color="#f68037" />
      </mesh>
    </group>
  );
}
