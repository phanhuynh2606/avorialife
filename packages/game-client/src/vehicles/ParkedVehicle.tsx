import type { VehicleCode, VehiclePaint, VehicleUpgradeLevels } from "@avoria/game-config";
import { CONTEXT_ACTION, type GameBridge } from "../bridge";
import { citySurfaceHeight } from "../city-surface";
import { useContextInteraction } from "../hooks/use-context-interaction";
import { usePlayerPos } from "../hooks/use-player-pos";
import { VehicleMesh } from "../vehicles";

interface ParkedVehicleProps {
  bridge?: GameBridge;
  code: VehicleCode;
  customization?: VehiclePaint;
  upgrades?: VehicleUpgradeLevels;
  plate?: string;
  pose: { x: number; z: number; yaw: number };
}

export function ParkedVehicle({ bridge, code, pose, customization, upgrades, plate }: ParkedVehicleProps) {
  const player = usePlayerPos();
  useContextInteraction(bridge, () => {
    const distance = Math.hypot(player.x - pose.x, player.z - pose.z);
    return distance <= 2
      ? {
          id: `parked:${code}:${pose.x}:${pose.z}`,
          kind: CONTEXT_ACTION.MOUNT,
          distance,
          activate: () => bridge?.send({ type: "toggleRide", on: true }),
        }
      : null;
  });

  return (
    <group
      name="parked-bicycle"
      position={[pose.x, citySurfaceHeight(pose.x, pose.z) + 0.008, pose.z]}
      rotation-y={pose.yaw}
    >
      <VehicleMesh customization={customization} upgrades={upgrades} plate={plate} kind={code} />
    </group>
  );
}
