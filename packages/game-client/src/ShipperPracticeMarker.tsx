import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { RingGeometry } from "three/webgpu";
import { SHIPPER_PRACTICE_PARK } from "@avoria/game-config";
import type { GameBridge } from "./bridge";
import { citySurfaceHeight } from "./city-surface";
import { usePlayerPos } from "./hooks/use-player-pos";

const SEGMENTS = 48;

export function ShipperPracticeMarker({
  holdSeconds,
  maxSpeed,
  bridge,
  progressKey,
}: {
  holdSeconds: number;
  maxSpeed: number;
  bridge: GameBridge;
  progressKey: string;
}) {
  return <ShipperStopRing point={SHIPPER_PRACTICE_PARK} holdSeconds={holdSeconds} maxSpeed={maxSpeed} cone
    onProgress={(distance, progress) => bridge.emit({ type: "shipperArrivalProgress", key: progressKey, distance, progress })} />;
}

export function ShipperStopRing({ point, holdSeconds, maxSpeed, cone = false, onProgress }: {
  point: { x: number; y: number; radius: number };
  holdSeconds: number;
  maxSpeed: number;
  cone?: boolean;
  onProgress?: (distance: number, progress: number) => void;
}) {
  const fill = useRef<RingGeometry>(null);
  const pos = usePlayerPos();
  const previous = useRef({ x: pos.x, y: pos.z });
  const held = useRef(0);
  const reportIn = useRef(0);
  // Vòng hiển thị theo chuyển động tại máy người chơi; API xác nhận bằng mẫu realtime.
  useFrame((_, dt) => {
    const last = previous.current;
    const distance = Math.hypot(pos.x - last.x, pos.z - last.y);
    last.x = pos.x;
    last.y = pos.z;
    const toCenter = Math.hypot(pos.x - point.x, pos.z - point.y);
    held.current =
      toCenter <= point.radius && distance <= maxSpeed * dt
        ? Math.min(holdSeconds, held.current + Math.min(dt, 0.08))
        : 0;
    const segments = Math.min(
      SEGMENTS,
      Math.floor((SEGMENTS * held.current) / holdSeconds),
    );
    fill.current?.setDrawRange(0, segments * 6);
    reportIn.current -= dt;
    if (onProgress && reportIn.current <= 0) {
      reportIn.current = 0.2;
      onProgress(toCenter, held.current / holdSeconds);
    }
  });
  return (
    <group
      position={[point.x, citySurfaceHeight(point.x, point.y) + 0.024, point.y]}
    >
      <mesh rotation-x={-Math.PI / 2}>
        <ringGeometry args={[Math.max(0, point.radius - 0.13), point.radius, SEGMENTS]} />
        <meshBasicMaterial
          color="#65e39a"
          transparent
          opacity={0.65}
          depthWrite={false}
        />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.008}>
        <ringGeometry
          ref={fill}
          drawRange={{ start: 0, count: 0 }}
          args={[Math.max(0, point.radius - 0.25), point.radius, SEGMENTS]}
        />
        <meshBasicMaterial color="#65e39a" />
      </mesh>
      {cone && <mesh position={[point.radius, 0.35, 0]}>
        <coneGeometry args={[0.18, 0.7, 12]} />
        <meshStandardMaterial color="#f68037" />
      </mesh>}
    </group>
  );
}
