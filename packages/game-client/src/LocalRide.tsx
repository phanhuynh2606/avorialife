import { Suspense, useEffect, useState, type ComponentProps } from "react";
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
  useEffect(
    () =>
      bridge?.onCommand((command) => {
        if (command.type === "shipperPassenger") setLoad({ carrying: command.carrying, bulky: !!command.bulky });
      }),
    [bridge],
  );

  const kind = vehicleKindOf(vehicle.kind);
  const seat = vehicleRiderSeat(vehicle.kind);
  return (
    <>
      <VehicleMesh {...vehicle} bulky={load.bulky && kind === "car"} />
      {shipperOnDuty && !load.carrying && <ShipperCargoBox vehicle={vehicle.kind} skin={cargoBoxSkin} careerTier={careerTier} />}
      {load.carrying &&
        showPassenger &&
        PASSENGER_NPC &&
        (kind === "motorbike" || kind === "ebike") && (
          // shortcut: dùng dáng ngồi NPC và dịch 0,45 m về sau; chỉnh lại từng yên khi có clip ngồi sau xe.
          <group
            name="shipper-passenger"
            position={[
              seat.x,
              RIDER_HIP_HEIGHT + seat.y,
              seat.z - REAR_SEAT_OFFSET,
            ]}
          >
            <Suspense fallback={null}>
              <NpcModel
                code={PASSENGER_NPC}
                action={NPC_ACTION.SIT}
                anchorSeatedHips
                shipperHelmet
              />
            </Suspense>
          </group>
        )}
    </>
  );
}
