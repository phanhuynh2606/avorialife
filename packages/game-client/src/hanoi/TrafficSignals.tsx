import {
  createContext,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import {
  HANOI_SIGNALS,
  HANOI_SURFACE,
  SHIPPER_CONFIG,
  SIGNAL_PHASE,
  signalPhase,
} from "@avoria/game-config";
import type { GameBridge } from "../bridge";
import { useDispose } from "../hooks/use-dispose";
import { useNearbyInstances } from "../hooks/use-nearby-instances";

// Keep the overhead lamp in view when the vehicle is stopped at the line.
const SIGNAL_SETBACK = 3;
const HEAD_HEIGHT = 3.25;
function buildSignals() {
  const body = new THREE.InstancedMesh(
    new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial(),
    HANOI_SIGNALS.length * 4,
  );
  const pose = new THREE.Object3D();
  const color = new THREE.Color();
  let slot = 0;
  for (const line of HANOI_SIGNALS) {
    const { x, y, ux, uy, halfWidth: w } = line;
    pose.rotation.y = Math.atan2(ux, uy);
    function box(
      right: number,
      height: number,
      width: number,
      h: number,
      depth: number,
      tint: string,
      ahead = SIGNAL_SETBACK,
    ) {
      pose.position.set(
        x + uy * right - ux * ahead,
        height,
        y - ux * right - uy * ahead,
      );
      pose.scale.set(width, h, depth);
      pose.updateMatrix();
      body.setMatrixAt(slot, pose.matrix);
      body.setColorAt(slot++, color.set(tint));
    }
    box(0, HANOI_SURFACE.road + 0.012, 2 * w, 0.012, 0.36, "#fffdf1", 0);
    box(w + 0.45, 1.975, 0.16, 3.95, 0.16, "#40505a");
    box((w + 0.45) / 2, HEAD_HEIGHT + 0.6, w + 0.5, 0.15, 0.15, "#40505a");
    box(0, HEAD_HEIGHT, 0.56, 1.52, 0.35, "#162431");
  }
  const lights = [0, 1].flatMap((axis) => {
    const lines = HANOI_SIGNALS.filter((l) => l.axis === axis);
    return [SIGNAL_PHASE.RED, SIGNAL_PHASE.YELLOW, SIGNAL_PHASE.GREEN].map(
      (phase, i) => {
        const mesh = new THREE.InstancedMesh(
          new THREE.SphereGeometry(0.2, 12, 8),
          new THREE.MeshBasicMaterial({ toneMapped: false }),
          lines.length,
        );
        lines.forEach(({ x, y, ux, uy }, index) => {
          mesh.setMatrixAt(
            index,
            new THREE.Matrix4().makeTranslation(
              x + ux * (0.17 - SIGNAL_SETBACK),
              HEAD_HEIGHT + (1 - i) * 0.46,
              y + uy * (0.17 - SIGNAL_SETBACK),
            ),
          );
        });
        return { mesh, axis, phase, on: [0xff2935, 0xffca18, 0x12ff88][i]! };
      },
    );
  });
  return { lights, meshes: [body, ...lights.map((l) => l.mesh)] };
}

export const StoppedAxes = createContext<readonly boolean[]>([]);
export function TrafficSignals({
  bridge,
  children,
}: {
  bridge?: GameBridge;
  children: ReactNode;
}) {
  const stopped = useMemo(() => [false, false], []);
  const { lights, meshes } = useMemo(buildSignals, []);
  const clock = useRef({ config: SHIPPER_CONFIG.trafficSignals, offset: 0 });
  useEffect(
    () =>
      bridge?.onCommand((cmd) => {
        if (cmd.type === "trafficSignals") clock.current = cmd;
      }),
    [bridge],
  );
  useNearbyInstances(meshes, 100);
  useDispose(meshes, (list) =>
    list.forEach((mesh) => {
      mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }),
  );
  useFrame(() => {
    const { config, offset } = clock.current;
    const now = performance.timeOrigin + performance.now() + offset;
    for (let axis = 0; axis < stopped.length; axis++) {
      const active = signalPhase(now, axis, config);
      stopped[axis] = active !== SIGNAL_PHASE.GREEN;
      for (const light of lights)
        if (light.axis === axis)
          light.mesh.material.color.setHex(
            active === light.phase ? light.on : 0x29323a,
          );
    }
  }, -1);
  return (
    <StoppedAxes.Provider value={stopped}>
      {children}
      {meshes.map((mesh) => (
        <primitive key={mesh.uuid} object={mesh} />
      ))}
    </StoppedAxes.Provider>
  );
}
