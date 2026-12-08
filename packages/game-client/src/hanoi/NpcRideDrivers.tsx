import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import type { RidePose } from "@avoria/contracts";
import type { GameBridge } from "../bridge";
import { citySurfaceHeight } from "../city-surface";
import { useDispose } from "../hooks/use-dispose";
import { AMBIENT_COLORS, createAmbientMesh } from "./ambient-models";

const MAX_DRIVERS = 32;
const UPDATE_EXPIRY_MS = 1500;
export const NPC_RIDE_SEAT = { y: 0.33, z: -0.69 };

export function NpcRideDrivers({ bridge }: { bridge: GameBridge }) {
  const batch = useMemo(() => createAmbientMesh("motorbike", MAX_DRIVERS), []);
  const data = useMemo(
    () => ({
      drivers: new Map<
        string,
        { target: RidePose; pose: RidePose; at: number; meters: number }
      >(),
      transform: new THREE.Object3D(),
    }),
    [],
  );
  useDispose(batch, ({ mesh, material, geometry }) => {
    mesh.dispose();
    material.dispose();
    geometry.dispose();
  });
  useEffect(
    () =>
      bridge.onCommand((command) => {
        if (command.type !== "npcRideDriver") return;
        const { id, pose } = command.driver;
        if (!pose) {
          data.drivers.delete(id);
          return;
        }
        const driver = data.drivers.get(id);
        const at = performance.now();
        if (driver) Object.assign(driver, { target: pose, at });
        else
          data.drivers.set(id, {
            target: pose,
            pose: { ...pose },
            at,
            meters: 0,
          });
      }),
    [bridge, data],
  );

  useFrame((_, dt) => {
    let count = 0;
    const now = performance.now();
    for (const [id, driver] of data.drivers) {
      if (now - driver.at > UPDATE_EXPIRY_MS) {
        data.drivers.delete(id);
        continue;
      }
      if (count >= batch.capacity) continue;
      const { pose, target } = driver;
      const x = THREE.MathUtils.damp(pose.x, target.x, 20, dt);
      const y = THREE.MathUtils.damp(pose.y, target.y, 20, dt);
      driver.meters += Math.hypot(x - pose.x, y - pose.y);
      pose.x = x;
      pose.y = y;
      const turn = target.yaw - pose.yaw;
      pose.yaw +=
        Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-20 * dt));
      const model = data.transform;
      model.position.set(x, citySurfaceHeight(x, y), y);
      model.rotation.y = pose.yaw;
      model.updateMatrix();
      batch.mesh.setMatrixAt(count, model.matrix);
      batch.mesh.setColorAt(count, AMBIENT_COLORS[3]!);
      batch.motion.setX(count, driver.meters);
      count++;
    }
    batch.mesh.count = count;
    if (count) {
      batch.mesh.instanceMatrix.needsUpdate = true;
      batch.mesh.instanceColor!.needsUpdate = true;
      batch.motion.needsUpdate = true;
    }
  });
  return <primitive object={batch.mesh} />;
}
