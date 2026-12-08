import { Suspense, useCallback, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Group, Vector3 } from "three/webgpu";
import {
  FISHING_CONFIG,
  isPathWalkable,
  NPCS,
  POIS,
  poiDoorAreas,
  TEA_SHOP_POI,
} from "@avoria/game-config";
import type { GameBridge, GameCommand } from "./bridge";
import { citySurfaceHeight } from "./city-surface";
import { usePlayerPos } from "./hooks/use-player-pos";
import { NPC_ACTION } from "./npc-animation";
import { NpcModel } from "./npcs";
import { OverheadBubble } from "./speechBubble";

type Handoff = Extract<GameCommand, { type: "shipperHandoff" }>;
const HOST_WALK_DISTANCE = 1;
const HOST_WALK_SECONDS = 0.9;
const PANEL_ANCHOR_INTERVAL = 0.1;
const GENERIC_HOST = POIS.find((poi) => poi.code === TEA_SHOP_POI)?.npc;
const PASSENGER = POIS.find((poi) => poi.code === FISHING_CONFIG.poi)?.npc;

export function ShipperStreetHandoff({
  bridge,
  handoff,
}: {
  bridge: GameBridge;
  handoff: Handoff | null;
}) {
  const player = usePlayerPos();
  const anchor = useMemo(() => new Vector3(), []);
  const wait = useRef(0);
  useFrame(({ camera }, dt) => {
    if (!handoff?.active) return;
    wait.current += dt;
    if (wait.current < PANEL_ANCHOR_INTERVAL) return;
    wait.current = 0;
    anchor
      .set(player.x, citySurfaceHeight(player.x, player.z) + 1.35, player.z)
      .project(camera);
    bridge.emit({
      type: "shipperHandoffAnchor",
      x: Math.max(0, Math.min(1, (anchor.x + 1) / 2)),
      y: Math.max(0, Math.min(1, (1 - anchor.y) / 2)),
    });
  });

  return <>
    {handoff?.host && <ReceivingNpc key={handoff.host.orderId} host={handoff.host} />}
    {handoff?.boarding && <BoardingGroup key={handoff.boarding.orderId} boarding={handoff.boarding} />}
  </>;
}

function BoardingGroup({ boarding }: { boarding: NonNullable<Handoff["boarding"]> }) {
  const player = usePlayerPos();
  const refs = useRef<Array<Group | null>>([]);
  const [spots] = useState(() => {
    const target = { x: player.x, y: player.z };
    return Array.from({ length: boarding.count }, (_, index) => {
      const angle = index * 2 * Math.PI / boarding.count;
      const directions = [angle, angle + Math.PI / 4, angle - Math.PI / 4, angle + Math.PI];
      return directions.map((direction) => ({
        x: target.x + Math.cos(direction) * 4,
        y: target.y + Math.sin(direction) * 4,
      })).find((from) => isPathWalkable(from, target)) ?? target;
    });
  });
  useFrame(() => {
    const now = performance.timeOrigin + performance.now();
    const duration = boarding.seconds * 1000;
    spots.forEach((from, index) => {
      const npc = refs.current[index];
      if (!npc) return;
      const walkEnd = boarding.localReadyAt - (spots.length - 1 - index) * duration * 0.08;
      const progress = Math.min(1, Math.max(0, 1 - (walkEnd - now) / duration));
      const dx = player.x - from.x;
      const dz = player.z - from.y;
      const x = from.x + dx * progress;
      const z = from.y + dz * progress;
      npc.visible = progress < 1;
      npc.rotation.y = Math.atan2(dx, dz);
      npc.position.set(x, citySurfaceHeight(x, z), z);
    });
  });
  return <>{spots.map((_, index) => (
    <group key={NPCS[index]!.code} visible={false} ref={(node) => { refs.current[index] = node; }}>
      <Suspense fallback={null}>
        <NpcModel code={NPCS[index]!.code} action={NPC_ACTION.WALK} />
      </Suspense>
    </group>
  ))}</>;
}

function ReceivingNpc({ host }: { host: NonNullable<Handoff["host"]> }) {
  const player = usePlayerPos();
  const group = useRef<Group>(null);
  const elapsed = useRef(0);
  const ready = useRef(false);
  const startWalking = useCallback(() => { ready.current = true; }, []);
  const [arrived, setArrived] = useState(false);
  const scene = useMemo(() => {
    const poi = POIS.find((p) => p.code === host.poi);
    const npc = host.passenger ? PASSENGER : (poi?.npc ?? GENERIC_HOST);
    if (!poi || !npc) return null;
    const playerPoint = { x: player.x, y: player.z };
    const length =
      Math.hypot(playerPoint.x - poi.at.x, playerPoint.y - poi.at.y) || 1;
    const dx = (playerPoint.x - poi.at.x) / length;
    const dy = (playerPoint.y - poi.at.y) / length;
    if (host.passenger) {
      const out = { x: playerPoint.x + HOST_WALK_DISTANCE, y: playerPoint.y };
      const to = isPathWalkable(playerPoint, out) ? out : playerPoint;
      return { npc, from: playerPoint, to, yaw: -Math.PI / 2 };
    }
    const entrance = poiDoorAreas(poi.code)?.find(
      (area) =>
        isPathWalkable(area.entrance, poi.at) &&
        Math.hypot(area.entrance.x - poi.at.x, area.entrance.y - poi.at.y) >
          0.1,
    );
    const out = {
      x: poi.at.x + dx * HOST_WALK_DISTANCE,
      y: poi.at.y + dy * HOST_WALK_DISTANCE,
    };
    const from = entrance?.entrance ?? poi.at;
    const to = entrance || !isPathWalkable(from, out) ? poi.at : out;
    return { npc, from, to, yaw: Math.atan2(dx, dy) };
  }, [host.passenger, host.poi, player]);
  useFrame((_, dt) => {
    if (!scene || !group.current || !ready.current || arrived) return;
    elapsed.current = Math.min(HOST_WALK_SECONDS, elapsed.current + dt);
    const t = elapsed.current / HOST_WALK_SECONDS;
    const x = scene.from.x + (scene.to.x - scene.from.x) * t;
    const z = scene.from.y + (scene.to.y - scene.from.y) * t;
    group.current.position.set(x, citySurfaceHeight(x, z) + 0.008, z);
    if (t === 1) setArrived(true);
  });
  if (!scene) return null;
  return (
    <group
      ref={group}
      position={[
        scene.from.x,
        citySurfaceHeight(scene.from.x, scene.from.y),
        scene.from.y,
      ]}
      rotation-y={scene.yaw}
    >
      <Suspense fallback={null}>
        <NpcModel
          code={scene.npc}
          action={arrived ? NPC_ACTION.IDLE : NPC_ACTION.WALK}
          shipperHelmet={host.passenger}
          onReady={startWalking}
        />
      </Suspense>
      {arrived && <OverheadBubble chat={host.line} baseY={2.25} />}
    </group>
  );
}
