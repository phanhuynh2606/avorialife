import { Suspense, useEffect, useRef, useState, type ComponentProps } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group } from "three/webgpu";
import { usePlayerVehicle } from "./hooks/use-player-pos";
import { applyRock } from "./hanoi/ambient-effects";
import { FISHING_CONFIG, POIS } from "@avoria/game-config";
import type { GameBridge } from "./bridge";
import { NPC_ACTION } from "./npc-animation";
import { ShipperCargoBox } from "./ShipperGear";
import { NpcModel } from "./npcs";
import { VehicleMesh, vehicleKindOf, vehicleRiderSeat } from "./vehicles";

const PASSENGER_NPC = POIS.find((poi) => poi.code === FISHING_CONFIG.poi)?.npc;
const REAR_SEAT_OFFSET = 0.45;
const RIDER_HIP_HEIGHT = 0.92;

export function LocalRide({
  bridge,
  showPassenger,
  shipperOnDuty,
  cargoBoxSkin,
  careerTier,
  ...vehicle
}: ComponentProps<typeof VehicleMesh> & {
  bridge?: GameBridge;
  showPassenger: boolean;
  shipperOnDuty: boolean;
  cargoBoxSkin: string | null;
  careerTier: number;
}) {
  const [load, setLoad] = useState({ carrying: false, bulky: false });
  const shell = useRef<Group>(null);
  const player = usePlayerVehicle();
  useFrame(({ clock }) => {
    if (!shell.current) return;
    applyRock(shell.current.rotation, 0, 0, player, clock.elapsedTime);
  });
  useEffect(
    () =>
      bridge?.onCommand((command) => {
        if (command.type === "shipperPassenger") setLoad({ carrying: command.carrying, bulky: !!command.bulky });
      }),
    [bridge],
  );

  return (
    <group ref={shell}>
      <VehicleMesh {...vehicle} bulky={load.bulky && vehicleKindOf(vehicle.kind) === "car"} />
      {shipperOnDuty && !load.carrying && <ShipperCargoBox vehicle={vehicle.kind} skin={cargoBoxSkin} careerTier={careerTier} />}
      {load.carrying && showPassenger && <ShipperPassenger vehicle={vehicle.kind} />}
    </group>
  );
}

export function ShipperPassenger({ vehicle }: { vehicle: ComponentProps<typeof VehicleMesh>["kind"] }) {
  const kind = vehicleKindOf(vehicle);
  if (!PASSENGER_NPC || (kind !== "motorbike" && kind !== "ebike")) return null;
  const seat = vehicleRiderSeat(vehicle);
  // shortcut: dùng dáng ngồi NPC và dịch 0,45 m về sau; chỉnh lại từng yên khi có clip ngồi sau xe.
  return (
    <group name="shipper-passenger" position={[seat.x, RIDER_HIP_HEIGHT + seat.y, seat.z - REAR_SEAT_OFFSET]}>
      <Suspense fallback={null}>
        <NpcModel code={PASSENGER_NPC} action={NPC_ACTION.SIT} anchorSeatedHips />
      </Suspense>
    </group>
  );
}
