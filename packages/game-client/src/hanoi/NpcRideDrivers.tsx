import { useEffect, useMemo, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import type { RidePose } from "@avoria/contracts";
import { AMBIENT_VEHICLE_MODELS } from "@avoria/assets-manifest";
import type { GameBridge } from "../bridge";
import { citySurfaceHeight } from "../city-surface";
import { setDynamicGroup, type DynamicCollider } from "../dynamic-colliders";
import { useDispose } from "../hooks/use-dispose";
import { usePlayerPos } from "../hooks/use-player-pos";
import { usePrecompiled } from "../hooks/use-precompiled";
import { AMBIENT_COLORS } from "./ambient-models";
import {
  createAmbientFleet,
  disposeAmbientFleet,
  STREET_RIDERS,
} from "./ambient-vehicles";
import { useAmbientVehicleModels } from "../hooks/use-ambient-vehicle-models";

const MAX_DRIVERS = 32;
const UPDATE_EXPIRY_MS = 1500;
export const NPC_RIDE_SEAT = { y: 0.33, z: -0.69 };
const WHITE = new THREE.Color("white");
const CRAB = new THREE.Color("#ff691d");
const DRIVER_MODELS = [
  ...AMBIENT_VEHICLE_MODELS.motorbike.slice(1),
  STREET_RIDERS,
];
const NO_MODELS: readonly string[] = [];

interface NpcRideDriversProps {
  bridge: GameBridge;
}

export function NpcRideDrivers({ bridge }: NpcRideDriversProps) {
  const player = usePlayerPos();
  const [requested, setRequested] = useState(false);
  const models = useAmbientVehicleModels(requested ? DRIVER_MODELS : NO_MODELS);
  const batch = useMemo(
    () =>
      createAmbientFleet(
        "motorbike",
        MAX_DRIVERS,
        models.slice(0, -1),
        models.at(-1),
      )[0]!,
    [models],
  );
  const ready = usePrecompiled(batch.mesh);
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
  useDispose(batch, (batch) => disposeAmbientFleet([batch]));
  useEffect(() => () => setDynamicGroup("ride-drivers", []), []);
  useEffect(
    () =>
      bridge.onCommand((command) => {
        if (command.type !== "npcRideDriver") return;
        const { id, pose } = command.driver;
        if (!pose) {
          data.drivers.delete(id);
          return;
        }
        setRequested(true);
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
    if (!ready) return;
    let count = 0;
    const now = performance.now();
    const list: DynamicCollider[] = [];
    for (const [id, driver] of data.drivers) {
      if (now - driver.at > UPDATE_EXPIRY_MS) {
        data.drivers.delete(id);
        continue;
      }
      if (count >= MAX_DRIVERS) continue;
      const { pose, target } = driver;
      const x = THREE.MathUtils.damp(pose.x, target.x, 20, dt);
      const y = THREE.MathUtils.damp(pose.y, target.y, 20, dt);
      const distance = Math.hypot(x - pose.x, y - pose.y);
      driver.meters += distance;
      pose.x = x;
      pose.y = y;
      const turn = target.yaw - pose.yaw;
      const rotation =
        Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-20 * dt));
      pose.yaw += rotation;
      const model = data.transform;
      model.position.set(x, citySurfaceHeight(x, y), y);
      model.rotation.y = pose.yaw;
      model.updateMatrix();
      batch.mesh.setMatrixAt(count, model.matrix);
      if (batch.paint) batch.paint.setXYZ(count, CRAB.r, CRAB.g, CRAB.b);
      else
        batch.mesh.setColorAt(
          count,
          batch.textured ? WHITE : AMBIENT_COLORS[3]!,
        );
      batch.motion.setXY(
        count,
        driver.meters,
        distance > 0.001
          ? THREE.MathUtils.clamp(
              Math.atan((1.2 * rotation) / distance),
              -0.5,
              0.5,
            )
          : 0,
      );
      // Chặn xe tài xế Crab khác; bỏ qua nếu người chơi đang ngồi sát đúng trên chiếc xe đó
      const d2 = (x - player.x) ** 2 + (y - player.z) ** 2;
      if (d2 > 0.49 && d2 <= 625)
        list.push({
          kind: "box",
          x,
          z: y,
          halfL: 0.36,
          halfD: 0.92,
          yaw: pose.yaw,
          height: 1.35,
        });
      count++;
    }
    setDynamicGroup("ride-drivers", list);
    batch.mesh.count = count;
    if (count) {
      batch.mesh.instanceMatrix.needsUpdate = true;
      (batch.paint ?? batch.mesh.instanceColor!).needsUpdate = true;
      batch.motion.needsUpdate = true;
    }
  });
  return <primitive object={batch.mesh} visible={ready} dispose={null} />;
}
