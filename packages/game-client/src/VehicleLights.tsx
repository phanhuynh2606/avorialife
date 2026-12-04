import { useFrame } from "@react-three/fiber";
import { useRef, type RefObject } from "react";
import { float, smoothstep, uv } from "three/tsl";
import * as THREE from "three/webgpu";

type LampPosition = readonly [x: number, y: number, z: number];

export interface VehicleLampPositions {
  front: LampPosition;
  rear: LampPosition;
}

const BEAM_LENGTH = 13;
const BEAM_WIDTH = 5;
const across = uv().x.sub(0.5).abs().mul(2);
const forward = uv().y;
const coneWidth = forward.mul(0.86).add(0.14);
const roadBeam = new THREE.MeshBasicNodeMaterial({
  color: "#ffeac4",
  blending: THREE.AdditiveBlending,
  transparent: true,
  depthWrite: false,
  toneMapped: false,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  side: THREE.BackSide,
});
roadBeam.opacityNode = float(0.40)
  .mul(smoothstep(0, 0.12, forward))
  .mul(smoothstep(0.18, 1, forward).oneMinus())
  .mul(smoothstep(0.38, 1, across.div(coneWidth)).oneMinus());

interface VehicleLightsProps {
  lamps: VehicleLampPositions;
  enabled: boolean;
  speedRef: RefObject<number>;
}

export function VehicleLights({ lamps, enabled, speedRef }: VehicleLightsProps) {
  const rear = useRef<THREE.Group>(null);
  const tail = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const last = useRef(Math.abs(speedRef.current));
  const brakeHold = useRef(0);
  const { front, rear: tailPosition } = lamps;
  const fronts = front[0] ? [-front[0], front[0]] : [0];
  const rears = tailPosition[0] ? [-tailPosition[0], tailPosition[0]] : [0];

  useFrame((_, dt) => {
    const speed = speedRef.current;
    const magnitude = Math.abs(speed);
    if (speed < -0.08 || (last.current > 0.3 && last.current - magnitude > 1.2 * dt)) {
      brakeHold.current = 0.24;
    } else {
      brakeHold.current = Math.max(0, brakeHold.current - dt);
    }
    last.current = magnitude;
    const braking = brakeHold.current > 0;
    if (rear.current) rear.current.visible = enabled || braking;
    for (const material of tail.current) {
      material?.color.setRGB(braking ? 1.8 : 0.72, braking ? 0.03 : 0.007, 0.01);
    }
  });

  return (
    <>
      {enabled && (
        <>
          {fronts.map((x) => (
            <mesh key={x} position={[x, front[1], front[2]]} scale={front[0] ? [0.12, 0.042, 1] : [0.063, 0.037, 1]}>
              <circleGeometry args={[1, 16]} />
              <meshBasicMaterial color="#fff3cb" toneMapped={false} />
            </mesh>
          ))}
          <mesh position={[0, 0.032, front[2] + BEAM_LENGTH / 2]} rotation-x={Math.PI / 2} renderOrder={1}>
            <planeGeometry args={[BEAM_WIDTH, BEAM_LENGTH]} />
            <primitive attach="material" object={roadBeam} />
          </mesh>
        </>
      )}
      <group ref={rear} visible={enabled}>
        {rears.map((x, i) => (
          <mesh key={x} position={[x, tailPosition[1], tailPosition[2]]} rotation-y={Math.PI} scale={tailPosition[0] ? [0.10, 0.035, 1] : [0.047, 0.024, 1]}>
            <circleGeometry args={[1, 16]} />
            <meshBasicMaterial ref={(material) => { tail.current[i] = material; }} toneMapped={false} />
          </mesh>
        ))}
      </group>
    </>
  );
}
