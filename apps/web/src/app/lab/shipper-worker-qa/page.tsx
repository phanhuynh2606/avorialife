"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { SHIPPER_GOODS_SOURCE, SHIPPER_HANDOFF, SHIPPER_STATUS, type ShipperActive, type ShipperBoard } from "@avoria/contracts";
import { createGameBridge } from "@avoria/game-client/bridge";
import { POIS, SHIPPER_KIND, SHIPPER_CONFIG, TEA_SHOP_POI, SHIPPER_REGISTER_POI } from "@avoria/game-config";
import { CityPoiNav } from "../../../components/CityPoiNav";
import { Hud } from "../../../components/Hud";
import { ShipperHud } from "../../../components/play/ShipperHud";
import styles from "../../../components/play/DrivingExam.module.css";

const GameCanvas = dynamic(() => import("@avoria/game-client").then(({ GameCanvas }) => GameCanvas), { ssr: false });
const poi = POIS.find((entry) => entry.code === TEA_SHOP_POI)!;
const arrival = { ...poi.at, poi: poi.code, radius: SHIPPER_CONFIG.arrivalRadiusM, holdSeconds: SHIPPER_CONFIG.arrivalHoldSeconds, maxSpeed: SHIPPER_CONFIG.arrivalMaxSpeed, requiresVehicle: false };
const spawn = poi.at;
const key = "preview:dropoff";
const noop = () => {};

export default function Preview() {
  const bridge = useMemo(createGameBridge, []);
  const [handoff, setHandoff] = useState(false);
  const [deadlineAt, setDeadlineAt] = useState("");
  const [offerPreview, setOfferPreview] = useState(false);
  useEffect(() => {
    setOfferPreview(new URLSearchParams(window.location.search).has("offer"));
    setDeadlineAt(new Date(Date.now() + 5 * 60_000).toISOString());
    const update = (event: KeyboardEvent) => { if (event.key === "F8") setHandoff((value) => !value); };
    window.addEventListener("keydown", update);
    return () => window.removeEventListener("keydown", update);
  }, []);
  useEffect(() => {
    bridge.send({ type: "shipperArrival", target: handoff ? null : { ...arrival, key } });
    bridge.send({ type: "shipperHandoff", active: handoff,
      host: handoff ? { orderId: "fixture", poi: poi.code, line: "Tôi ra nhận hàng đây!" } : undefined });
  }, [bridge, handoff]);
  if (!deadlineAt) return null;
  const active = {
    id: "fixture", kind: SHIPPER_KIND.AGRI, pickedUp: true, dropoffPoi: poi.code, pickupPoi: poi.code, handoffEnabled: true,
    deadlineAt,
    status: handoff ? SHIPPER_STATUS.AT_DROPOFF : SHIPPER_STATUS.CARRYING,
    ...(handoff ? { handoff: { door: false, actions: [SHIPPER_HANDOFF.GIVE] } } : { arrival }),
  } as ShipperActive;
  const offer = offerPreview ? {
    offer: { ...active, dropoffPoi: SHIPPER_REGISTER_POI, distanceM: 254, item: { code: "qa", name: "Lúa mì", quantity: 1 }, goodsSource: SHIPPER_GOODS_SOURCE.MERCHANT },
    fareXu: 60, expiresAt: deadlineAt, serverNow: new Date(Date.parse(deadlineAt) - 5 * 60_000).toISOString(),
  } : null;
  return <main style={{ position: "fixed", inset: 0 }}>
    <GameCanvas bridge={bridge} forceWebGL initialQuality="Thấp" place="city" vehicle="bicycle" fuelM={10_000} autoRide citySpawn={spawn} />
    <Hud bridge={bridge} outdoorPosition={spawn}
      profile={{ username: "shipper", displayName: "Tài xế Crab", level: 18, currentXp: "0", xpToNextLevel: 100,
        energy: 100, maxEnergy: 100, hunger: 100, mood: 100, clean: 100, gold: "2000", gems: 0, tickets: 0 }}
      chat={{ active: true, messages: [], onSend: noop, onReport: noop, onEmote: noop }}
      onLogout={noop} onInventory={noop} onShop={noop} onSell={noop} />
    <CityPoiNav bridge={bridge} inCity initialPos={poi.at} mapOpen={false} onMapOpenChange={() => {}} onReturnFarm={() => {}} shipperTarget={poi.code} />
    <div className={styles.cityStatus}>
      <ShipperHud board={(offerPreview ? { active: null, shift: { endedAt: null } } : { active }) as ShipperBoard} bridge={bridge} arrivalKey={handoff ? null : key} offer={offer} bag={[]}
        clockOffset={0} onOpen={() => {}} onRefresh={async () => {}} onChanged={() => {}} onToast={() => {}} onOfferAnswered={() => {}} />
    </div>
  </main>;
}
