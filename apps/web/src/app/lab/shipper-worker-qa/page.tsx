"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { SHIPPER_HANDOFF, SHIPPER_STATUS, type ShipperActive, type ShipperBoard } from "@avoria/contracts";
import { createGameBridge } from "@avoria/game-client/bridge";
import { POIS, SHIPPER_KIND, SHIPPER_CONFIG, TEA_SHOP_POI } from "@avoria/game-config";
import { CityPoiNav } from "../../../components/CityPoiNav";
import { MobileDriveControls } from "../../../components/play/MobileDriveControls";
import { ShipperHud } from "../../../components/play/ShipperHud";
import styles from "../../../components/play/DrivingExam.module.css";

const GameCanvas = dynamic(() => import("@avoria/game-client").then(({ GameCanvas }) => GameCanvas), { ssr: false });
const poi = POIS.find((entry) => entry.code === TEA_SHOP_POI)!;
const arrival = { ...poi.at, poi: poi.code, radius: SHIPPER_CONFIG.arrivalRadiusM, holdSeconds: SHIPPER_CONFIG.arrivalHoldSeconds, maxSpeed: SHIPPER_CONFIG.arrivalMaxSpeed, requiresVehicle: false };
const spawn = poi.at;
const key = "preview:dropoff";

export default function Preview() {
  const bridge = useMemo(createGameBridge, []);
  const [handoff, setHandoff] = useState(false);
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    setMobile(window.innerWidth <= 700);
    const update = (event: KeyboardEvent) => { if (event.key === "F8") setHandoff((value) => !value); };
    window.addEventListener("keydown", update);
    return () => window.removeEventListener("keydown", update);
  }, []);
  useEffect(() => {
    bridge.send({ type: "shipperArrival", target: handoff ? null : { ...arrival, key } });
    bridge.send({ type: "shipperHandoff", active: handoff,
      host: handoff ? { orderId: "fixture", poi: poi.code, line: "Tôi ra nhận hàng đây!" } : undefined });
  }, [bridge, handoff]);
  const active = {
    id: "fixture", kind: SHIPPER_KIND.AGRI, pickedUp: true, dropoffPoi: poi.code, pickupPoi: poi.code, handoffEnabled: true,
    status: handoff ? SHIPPER_STATUS.AT_DROPOFF : SHIPPER_STATUS.CARRYING,
    ...(handoff ? { handoff: { door: false, actions: [SHIPPER_HANDOFF.GIVE] } } : { arrival }),
  } as ShipperActive;
  return <main style={{ position: "fixed", inset: 0 }}>
    <GameCanvas bridge={bridge} forceWebGL initialQuality="Thấp" place="city" vehicle="bicycle" fuelM={10_000} autoRide citySpawn={spawn} />
    <div className="hd2-outdoors">
      <MobileDriveControls bridge={bridge} mode="buttons" sens={1} leftHand={false} touchMode={mobile ? "on" : "auto"} />
    </div>
    <CityPoiNav bridge={bridge} inCity initialPos={poi.at} mapOpen={false} onMapOpenChange={() => {}} onReturnFarm={() => {}} shipperTarget={poi.code} />
    <div className={styles.cityStatus}>
      <ShipperHud board={{ active } as ShipperBoard} bridge={bridge} arrivalKey={handoff ? null : key} offer={null} bag={[]}
        clockOffset={0} onOpen={() => {}} onRefresh={async () => {}} onChanged={() => {}} onToast={() => {}} onOfferAnswered={() => {}} />
    </div>
  </main>;
}
