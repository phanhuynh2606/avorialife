// Người chơi khác ngoài phố: trong NEAR_R vẽ nhân vật đủ (tối đa maxNear người gần nhất), xa hơn ẩn hẳn.
// Bỏ tầng khối viên nang tô màu áo: nhìn như cột đỏ giữa đường, lộ rõ trước khi tới vùng sương.
// Ngoại hình thật do server gửi (r.look); người chưa có thì dùng màu mặc định.
import { PetCompanion } from "./PetCompanion";
import { useDispose } from "./hooks/use-dispose";
import { useContactShadow } from "./ContactShadows";
import { memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PresetAvatar } from "./avatar/PresetAvatar";
import { BENCH_CLIP, BICYCLE_CLIP, MOTORBIKE_CLIP, CAR_CLIP, SIT_CLIP, type AvatarClip } from "./avatar/constants";
import { benchFront, nearestBenchSeat, type BenchSeat } from "./hanoi/hanoi-benches";
import { stepRemoteBench, type BenchSpot, type RemoteBench } from "./bench-transition";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { CHARACTERS_CONFIG, GUILD_BADGE, HANOI_VEHICLE_FOOTPRINTS, SHIPPER_TIER_STYLES, VEHICLES, WEEKLY_BADGE_BOARDS, WORLD_CONFIG, nameBadgeStyle, type EmoteCode } from "@avoria/game-config";
import { setDynamicGroup, type DynamicCollider } from "./dynamic-colliders";
import { countStreetPlayers, streetPlayers } from "./hanoi/ambient-traffic";

const DEFAULT_COLORS = CHARACTERS_CONFIG.presets[CHARACTERS_CONFIG.defaultPreset]!.defaultColors;
import type { GameBridge, RemotePlayerView } from "./bridge";
import { namePlate } from "./npcs";
import { usePlayerPos } from "./hooks/use-player-pos";
import { CAR_CLIP_DURATION, CAR_CLIP_STAND, driverDoorAngle, driverSeatBlend, VehicleMesh, vehicleDriverDoor, vehicleKindOf, vehicleRiderSeat } from "./vehicles";
import { bicycleClipShift } from "./hooks/use-bicycle-transition";
import { RiderRig } from "./rider-rig";
import { ShipperCargoBox } from "./ShipperGear";
import { ShipperPassenger } from "./LocalRide";

import { OverheadBubble } from "./speechBubble";
import { citySurfaceHeight } from "./city-surface";
import { useTireTrails } from "./vehicles/TireTrails";
import { hallSeatOf } from "./interior/hall-seats";
import type { RealtimeMarriage, VehicleTransitionEvent } from "@avoria/contracts";
import { MarriageHearts } from "./MarriageHearts";
import { NPC_RIDE_SEAT } from "./hanoi/NpcRideDrivers";

// gần bằng mốc sương bắt đầu (60–110 m theo mức đồ họa) để người chơi khác không biến mất giữa chỗ còn nhìn rõ
const NEAR_R = 90;
// xa quá ngần này (dịch chuyển, đổi zone, mất gói lâu) thì đặt thẳng tới chỗ mới thay vì trượt dài
const TELEPORT = 6;
const VEHICLE_TRANSITION_TIMEOUT_MS = CAR_CLIP_DURATION * 1000 + 700;
const CAR_CLIP_Y = 0.03;
// Huy hiệu đến là object mới mỗi gói, nên so theo giá trị để không vẽ lại bảng tên mỗi lần di chuyển
const sameBadge = (a: RemotePlayerView["weeklyBadge"], b: RemotePlayerView["weeklyBadge"]) => a?.board === b?.board && a?.rank === b?.rank;

// xa hơn quãng này tính từ ghế là người đó chẳng còn ý định ngồi
const BENCH_REACH = 1.8;

type Remote = RemotePlayerView & { pos: THREE.Vector3; motionSpeed: number; vehicleSpeed: number; updatedAt: number };
type RemoteTransition = VehicleTransitionEvent & { startedAt: number; seconds: number; finished: boolean };

export function activeRemoteVehicleTransitionSide(
  transition: Pick<RemoteTransition, "mount" | "side" | "startedAt" | "finished"> | null,
  riding: boolean,
  now: number,
) {
  if (
    !transition ||
    now - transition.startedAt >= VEHICLE_TRANSITION_TIMEOUT_MS ||
    (transition.finished && transition.mount === riding)
  ) return null;
  // Server cũ chưa gửi bên xuống xe.
  return transition.side ?? 1;
}

function stepPos(pos: THREE.Vector3, r: Remote, dt: number) {
  const dx = r.x - pos.x,
    dz = r.y - pos.z,
    d = Math.hypot(dx, dz);
  if (d > TELEPORT) pos.set(r.x, 0, r.y);
  else if (r.npcRideYaw !== undefined) {
    pos.x = THREE.MathUtils.damp(pos.x, r.x, 20, dt);
    pos.z = THREE.MathUtils.damp(pos.z, r.y, 20, dt);
  } else if (d > 0.02) {
    const baseSpeed = r.riding
      ? (VEHICLES[r.vehicle ?? "bicycle"] ?? VEHICLES.bicycle!).speed
      : r.motionSpeed;
    const step = Math.min(d, baseSpeed * 1.25 * Math.min(dt, 0.05));
    pos.x += (dx / d) * step;
    pos.z += (dz / d) * step;
  }
  return { dx, dz, d };
}

const RemoteAvatar = memo(function RemoteAvatar({
  r,
  chat,
  emote,
  marriage,
  spousePosition,
  rain,
  night,
  onSelect,
  bridge,
}: {
  r: Remote;
  chat?: string;
  emote?: EmoteCode;
  marriage?: RealtimeMarriage | null;
  spousePosition?: () => THREE.Vector3 | undefined;
  rain: boolean;
  night: number;
  onSelect: (r: Remote) => void;
  bridge: GameBridge;
}) {
  const group = useRef<THREE.Group>(null);
  const avatarGroup = useRef<THREE.Group>(null);
  const doorAngle = useRef(0);
  const speedRef = useRef(0);
  const idleSteer = useRef(0);
  const showRider = useRef(false);
  const [pet, setPet] = useState({ id: r.petId, species: r.petSpecies, name: r.petName, scale: r.petScale, bestie: r.petBestie, accessory: r.petAccessory });
  const [moving, setMoving] = useState(false);
  const [running, setRunning] = useState(false);
  const [riding, setRiding] = useState(!!r.riding);
  const [transition, setTransition] = useState<RemoteTransition | null>(null);
  const [vehicleReady, setVehicleReady] = useState(false);
  const onVehicleReady = useCallback((ready: boolean) => {
    setVehicleReady(ready);
    if (ready) {
      const startedAt = performance.now();
      setTransition(current => current && current.seconds === 0 ? { ...current, startedAt } : current);
    }
  }, []);
  const [npcPassenger, setNpcPassenger] = useState(r.npcRideYaw !== undefined);
  const [shipperOnDuty, setShipperOnDuty] = useState(!!r.shipperOnDuty);
  const [shipperPassenger, setShipperPassenger] = useState(!!r.shipperPassenger);
  const [shipperCargoBoxSkin, setShipperCargoBoxSkin] = useState(r.shipperCargoBoxSkin);
  const shipperStyle = SHIPPER_TIER_STYLES[(r.shipperCareerTier ?? 0) - 1];
  const remoteCode = transition?.vehicle ?? r.vehicle ?? "bicycle";
  const vehicleKind = vehicleKindOf(remoteCode);
  const tires = useTireTrails(group, riding && !transition && vehicleKind === "car" ? remoteCode : undefined);
  const carDoor = transition ? vehicleDriverDoor(remoteCode) : null;
  const showVehicle = riding || !!transition;
  const remoteSeat = riding && !transition ? vehicleRiderSeat(remoteCode) : null;
  const avatarY = npcPassenger ? NPC_RIDE_SEAT.y : remoteSeat?.y ?? 0;
  const avatarZ = npcPassenger ? NPC_RIDE_SEAT.z : remoteSeat?.z ?? 0;
  useContactShadow(group, showVehicle ? vehicleKind : undefined);
  const [seated, setSeated] = useState(false);
  // "Ngồi" cạnh ghế đá: người đó còn phải đi tới trước ghế nên chờ đứng yên nơi đó mới diễn clip ngồi xuống
  // (clip giữ ở tư thế ngồi); rời chỗ là diễn clip đứng dậy rồi mới bám theo vị trí server
  const bench = useRef<{ seat: BenchSeat; front: BenchSeat; step: RemoteBench } | null>(null);
  const [benchClip, setBenchClip] = useState<AvatarClip | null>(null);
  const playerId = r.playerId;
  useEffect(() => bridge.onCommand((command) => {
    if (command.type === "remotes" || (command.type === "remoteDespawn" && command.playerId === playerId)) {
      setTransition(null);
    } else if (command.type === "remoteVehicleTransition" && command.transition.playerId === playerId) {
      const event = command.transition;
      if (vehicleKindOf(event.vehicle) === "car" && !vehicleDriverDoor(event.vehicle)) return;
      setTransition({ ...event, startedAt: performance.now(), seconds: 0, finished: false });
    }
  }), [bridge, playerId]);
  useEffect(() => {
    // biểu cảm sống 3 giây và effect chạy lại theo từng gói vị trí: đã có lệnh ngồi thì giữ nguyên
    if (emote !== "sit" || r.riding || bench.current) return;
    const seat = nearestBenchSeat(r.x, r.y);
    if (seat) bench.current = { seat, front: benchFront(seat), step: { phase: "approach", seconds: 0 } };
  }, [emote, r]);
  const plate = useMemo(() => {
    const badge = r.guildBadge;
    const badgeLabel = badge === GUILD_BADGE.GOLD ? "Vàng" : badge === GUILD_BADGE.SILVER ? "Bạc" : badge === GUILD_BADGE.BRONZE ? "Đồng" : "";
    const guild = r.guildTag ? [`[${r.guildTag}]`, badgeLabel].filter(Boolean).join(" · ") : "";
    const marriageSub = marriage ? `${marriage.ringTitle} · Phu thê cùng ${marriage.spouseDisplayName}` : "";
    // Máy chủ cũ chưa gửi weeklyBadge thì vẫn vẽ Vua Shipper theo shipperWeeklyRank.
    const honor = r.weeklyBadge !== undefined ? r.weeklyBadge : r.shipperWeeklyRank ? { board: WEEKLY_BADGE_BOARDS.SHIPPER, rank: r.shipperWeeklyRank } : null;
    const honorStyle = honor ? nameBadgeStyle(honor) : null;
    return namePlate(
      marriage ? `💍 ${r.username}` : r.username,
      [honorStyle?.text ?? r.activeTitleName, guild, marriageSub].filter(Boolean).join(" · "),
      { border: honorStyle?.color ?? shipperStyle?.color },
    );
  }, [r.username, r.guildTag, r.guildBadge, r.shipperWeeklyRank, r.weeklyBadge, r.activeTitleName, shipperStyle, marriage]);
  useDispose(plate, () => {
      plate.material.map?.dispose();
      plate.material.dispose();
    });
  useFrame((_, dt) => {
    plate.visible = !bridge.photo?.hideNames;
    if (shipperOnDuty !== !!r.shipperOnDuty) setShipperOnDuty(!!r.shipperOnDuty);
    if (shipperPassenger !== !!r.shipperPassenger) setShipperPassenger(!!r.shipperPassenger);
    if (shipperCargoBoxSkin !== r.shipperCargoBoxSkin) setShipperCargoBoxSkin(r.shipperCargoBoxSkin);
    const g = group.current;
    if (!g) return;
    if (pet.id !== r.petId || pet.species !== r.petSpecies || pet.name !== r.petName || pet.scale !== r.petScale || pet.bestie !== r.petBestie || pet.accessory !== r.petAccessory) {
      setPet({ id: r.petId, species: r.petSpecies, name: r.petName, scale: r.petScale, bestie: r.petBestie, accessory: r.petAccessory });
    }
    const side = transition && r.npcRideYaw === undefined &&
      Math.hypot(r.x - transition.pose.x, r.y - transition.pose.y) <= TELEPORT
      ? activeRemoteVehicleTransitionSide(transition, !!r.riding, performance.now())
      : null;
    // Giữ tư thế đứng cạnh cửa trong lúc máy người xem nạp GLB và biên dịch vật liệu.
    if (side !== null && transition?.mount && !vehicleReady) return;
    if (!!r.riding !== riding) setRiding(!!r.riding);
    if (avatarGroup.current) avatarGroup.current.scale.x = side ?? 1;
    if (transition) {
      const { mount, pose } = transition;
      if (side !== null) {
        g.position.set(pose.x, citySurfaceHeight(pose.x, pose.y) + 0.008, pose.y);
        g.rotation.y = pose.yaw;
        r.pos.copy(g.position);
        speedRef.current = 0;
        transition.seconds += dt;
        if (carDoor) {
          const blend = driverSeatBlend(mount, transition.seconds);
          const [seatX, seatY, seatZ] = carDoor.seatShift ?? [0, 0, 0];
          avatarGroup.current?.position.set(
            THREE.MathUtils.lerp(side * (carDoor.stand[0] - CAR_CLIP_STAND[0]), seatX, blend),
            CAR_CLIP_Y + seatY * blend,
            THREE.MathUtils.lerp(carDoor.stand[1] - CAR_CLIP_STAND[1], seatZ, blend),
          );
          doorAngle.current = side * driverDoorAngle(mount, transition.seconds, carDoor);
        } else avatarGroup.current?.position.set(side * bicycleClipShift(remoteCode, mount, transition.seconds), 0, 0);
        return;
      }
      // Kết thúc ở vị trí server đã xác nhận, sau khi clip tự dịch nhân vật khỏi gốc xe.
      if (transition.finished && mount === !!r.riding) g.position.set(r.x, 0, r.y);
      setTransition(null);
    }
    doorAngle.current = 0;
    avatarGroup.current?.position.set(remoteSeat?.x ?? 0, avatarY, avatarZ);
    // Ghế đá: đứng yên trước ghế mới diễn clip ngồi; vị trí server rời chỗ đứng là đứng dậy
    const b = bench.current;
    if (b) {
      // "front" khi gói vị trí đã dừng ngay chỗ đứng trước ghế và nhân vật đã bám kịp (không còn giật tới ghế)
      const off = Math.hypot(r.x - b.front.x, r.y - b.front.z);
      const spot: BenchSpot =
        r.riding || Math.hypot(r.x - b.seat.x, r.y - b.seat.z) > BENCH_REACH ? "far"
        : b.step.phase === "approach"
          ? off < 0.2 && Math.hypot(g.position.x - r.x, g.position.z - r.y) < 0.15 ? "front" : "near"
          : off > 0.35 ? "left" : "front";
      const next = stepRemoteBench(b.step, dt, spot);
      if (!next) {
        bench.current = null;
        setBenchClip(null);
      } else if (next !== b.step) {
        b.step = next;
        setBenchClip(next.phase === "up" ? BENCH_CLIP.UP : next.phase === "seated" ? BENCH_CLIP.REST : BENCH_CLIP.DOWN);
      }
    }
    // ngồi bàn Cung Giải Trí: đặt vào ghế, quay vào bàn (presence vẫn là chỗ đứng trước bàn);
    // ghế đá: đứng tại chỗ trước ghế (clip tự lùi hông về ghế)
    const seat = hallSeatOf(r.playerId)
      ?? (bench.current && bench.current.step.phase !== "approach" ? bench.current.front : undefined);
    const { dx, dz, d } = seat ? { dx: 0, dz: 0, d: 0 } : stepPos(g.position, r, dt);
    if (seat) g.position.set(seat.x, 0, seat.z);
    g.position.y = citySurfaceHeight(g.position.x, g.position.z) + (r.riding ? 0.008 : 0);
    r.pos.copy(g.position);
    if (seat) g.rotation.y = seat.yaw;
    else if (r.npcRideYaw !== undefined) {
      const turn = r.npcRideYaw - g.rotation.y;
      g.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-20 * dt));
    } else if (r.riding && r.vehicleYaw !== undefined) g.rotation.y = r.vehicleYaw;
    else if (d > 0.02) g.rotation.y = Math.atan2(dx, dz);
    if (!!seat !== seated) setSeated(!!seat);
    const go = d > 0.05;
    const targetSpeed = r.riding && (go || performance.now() - r.updatedAt < 250) ? r.vehicleSpeed : 0;
    speedRef.current = THREE.MathUtils.damp(speedRef.current, targetSpeed, 10, dt);
    tires?.(dt, speedRef.current);
    if (go !== moving) setMoving(go);
    const run = !r.riding && r.motionSpeed > WORLD_CONFIG.walkSpeed;
    if (run !== running) setRunning(run);
    if ((r.npcRideYaw !== undefined) !== npcPassenger) setNpcPassenger(!npcPassenger);
  });
  const wetBike = rain && riding && vehicleKind !== "car";
  const coat = transition ? undefined : wetBike ? vehicleKind : rain && !riding && !seated ? "walk" : undefined;
  const bikeClip = vehicleKind === "motorbike" ? MOTORBIKE_CLIP : BICYCLE_CLIP;
  const transitionClip = transition && (!transition.mount || vehicleReady) && (carDoor
    ? transition.mount ? CAR_CLIP.ENTER : CAR_CLIP.EXIT
    : transition.mount ? bikeClip.MOUNT : bikeClip.DISMOUNT);
  return (
    <>
      {pet.species && <PetCompanion owner={group} ownerRunning={running || riding || npcPassenger} species={pet.species} name={pet.name} scale={pet.scale} bestie={pet.bestie} ownerName={r.username} accessory={pet.accessory}
        remote={pet.id ? { bridge, petId: pet.id } : undefined} />}
    <group
      ref={group}
      position={r.pos}
      onClick={(e) => {
        // kéo xoay camera thì không tính là bấm; chặn lan xuống mặt đất để mình không đi tới đó
        if (e.delta > 6) return;
        e.stopPropagation();
        onSelect(r);
      }}
      onPointerOver={() => (document.body.style.cursor = "pointer")}
      onPointerOut={() => (document.body.style.cursor = "")}
    >
      <group
        ref={avatarGroup}
        visible={VEHICLES[r.passengerVehicle ?? ""]?.kind !== "car" && (remoteSeat?.visible ?? true)}
      >
        <Suspense fallback={null}>
          {/* server chưa gửi ngoại hình thì hiện nhân vật mặc định */}
          <PresetAvatar
            preset={r.look?.preset}
            colors={r.look?.colors ?? DEFAULT_COLORS}
            outfit={r.look?.outfit}
            clip={transitionClip || benchClip || (npcPassenger ? SIT_CLIP : riding || seated ? "driving" : moving ? (running ? "run" : "walk") : emote === "wave" ? "waving" : "idle")}
            nonce={transition?.startedAt}
            transitionVehicle={transition?.vehicle}
            onFinished={transition ? () => { transition.finished = true; } : undefined}
            raincoat={coat}
            shipperOnDuty={shipperOnDuty}
            shipperCareerTier={r.shipperCareerTier}
          />
          {/* cùng chỗ ngồi + IK tay lái như người lái của mình, để máy nào nhìn cũng một dáng */}
          {showVehicle && vehicleReady && <RiderRig hide={showRider} steer={idleSteer} speed={speedRef} vehicle={carDoor && transition?.mount ? null : remoteCode}
            bicycleTransition={!!transition} keepDoorWristClear={carDoor?.keepWristClear} />}
        </Suspense>
      </group>
      {showVehicle && <VehicleMesh key={remoteCode} kind={remoteCode} customization={r.vehiclePaint} upgrades={r.vehicleUpgrades} plate={r.vehiclePlate} speedRef={speedRef} doorRef={doorAngle} rain={rain} night={night} onReadyChange={onVehicleReady} />}
      {showVehicle && shipperOnDuty && !shipperPassenger && <ShipperCargoBox vehicle={remoteCode} skin={shipperCargoBoxSkin} careerTier={r.shipperCareerTier} />}
      {riding && !transition && shipperPassenger && <ShipperPassenger vehicle={remoteCode} />}
      <primitive object={plate} position={[0, 1.95, 0]} />
      {marriage && spousePosition && <MarriageHearts ringCode={marriage.ringCode} inRange={() => {
        const spouse = spousePosition();
        return !!spouse && Math.hypot(r.pos.x - spouse.x, r.pos.z - spouse.z) <= marriage.heartRangeM;
      }} />}
      <OverheadBubble chat={chat} emote={emote} />
    </group>
    </>
  );
});

export function RemotePlayers({
  bridge,
  maxNear = 24,
  outdoors = false,
  rain = false,
  night = 0,
}: {
  bridge: GameBridge;
  maxNear?: number;
  outdoors?: boolean;
  rain?: boolean;
  night?: number;
}) {
  // dữ liệu từng người giữ trong ref (cập nhật mỗi gói không vẽ lại React); `nearIds` chỉ đổi khi người vào/ra tầng gần
  const all = useRef(new Map<string, Remote>());
  const [nearIds, setNearIds] = useState<string[]>([]);
  const [selfMarriage, setSelfMarriage] = useState<RealtimeMarriage | null>(null);
  const [, redrawMarriage] = useState(0);
  const [bubbles, setBubbles] = useState<Record<string, string>>({});
  const [emotes, setEmotes] = useState<Record<string, EmoteCode>>({});
  const bubbleTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const emoteTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const playerPos = usePlayerPos();

  useEffect(() => {
    const bt = bubbleTimers.current;
    const et = emoteTimers.current;
    return () => {
      bt.forEach(clearTimeout);
      bt.clear();
      et.forEach(clearTimeout);
      et.clear();
    };
  }, []);

  const clearPlayerVisuals = (playerId: string) => {
    const bt = bubbleTimers.current.get(playerId);
    if (bt) clearTimeout(bt);
    bubbleTimers.current.delete(playerId);
    const et = emoteTimers.current.get(playerId);
    if (et) clearTimeout(et);
    emoteTimers.current.delete(playerId);
    setBubbles((prev) => {
      if (!(playerId in prev)) return prev;
      const next = { ...prev };
      delete next[playerId];
      return next;
    });
    setEmotes((prev) => {
      if (!(playerId in prev)) return prev;
      const next = { ...prev };
      delete next[playerId];
      return next;
    });
  };

  const clearAllVisuals = () => {
    bubbleTimers.current.forEach(clearTimeout);
    bubbleTimers.current.clear();
    emoteTimers.current.forEach(clearTimeout);
    emoteTimers.current.clear();
    setBubbles({});
    setEmotes({});
  };

  const select = useCallback((r: Remote) => bridge.emit({
    type: "openPlayer",
    playerId: r.playerId,
    username: r.username,
    guildTag: r.guildTag,
    spouse: r.marriage?.spouseDisplayName ?? null,
  }), [bridge]);

  const refresh = () => {
    const near = [...all.current.values()]
      .map((r) => ({
        id: r.playerId,
        d: Math.hypot(r.x - playerPos.x, r.y - playerPos.z),
      }))
      .filter((x) => x.d <= NEAR_R)
      .sort((a, b) => a.d - b.d)
      .slice(0, maxNear)
      .map((x) => x.id)
      .sort();
    setNearIds((prev) => (prev.join() === near.join() ? prev : near));
  };

  useEffect(
    () =>
      bridge.onCommand((c) => {
        const m = all.current;
        if (c.type === "remotes") {
          setSelfMarriage(c.selfMarriage ?? null);
          m.clear();
          clearAllVisuals();
          for (const p of c.players)
            m.set(p.playerId, { ...p, pos: new THREE.Vector3(p.x, 0, p.y), motionSpeed: WORLD_CONFIG.walkSpeed, vehicleSpeed: 0, updatedAt: performance.now() });
          refresh();
        } else if (c.type === "remoteMoved") {
          const cur = m.get(c.player.playerId);
          if (cur) {
            const now = performance.now();
            const dt = (now - cur.updatedAt) / 1000;
            const dx = c.player.x - cur.x, dz = c.player.y - cur.y;
            const speed = dt > 0.03 && dt < 1 ? Math.hypot(dx, dz) / dt : 0;
            const yaw = c.player.vehicleYaw;
            const reverse = yaw !== undefined && dx * Math.sin(yaw) + dz * Math.cos(yaw) < 0;
            const marriageChanged = c.player.marriage !== undefined && c.player.marriage !== cur.marriage;
            const guildChanged =
              (c.player.guildTag !== undefined && c.player.guildTag !== cur.guildTag) ||
              (c.player.guildBadge !== undefined && c.player.guildBadge !== cur.guildBadge);
            const honorChanged = c.player.activeTitleName !== cur.activeTitleName || c.player.shipperWeeklyRank !== cur.shipperWeeklyRank || !sameBadge(c.player.weeklyBadge, cur.weeklyBadge) || c.player.shipperCareerTier !== cur.shipperCareerTier;
            const paint = c.player.vehiclePaint;
            const oldPaint = cur.vehiclePaint;
            const paintChanged = paint?.paint !== oldPaint?.paint || paint?.stripe !== oldPaint?.stripe ||
              paint?.finish !== oldPaint?.finish || paint?.rim !== oldPaint?.rim ||
              paint?.rimStyle !== oldPaint?.rimStyle;
            const plateChanged = c.player.vehiclePlate !== cur.vehiclePlate || paintChanged;
            const next = guildChanged || honorChanged || plateChanged ? { ...cur } : cur;
            Object.assign(next, c.player, {
              vehiclePaint: paintChanged ? paint : oldPaint,
              updatedAt: now,
              motionSpeed: speed > WORLD_CONFIG.walkSpeed * 1.3 ? WORLD_CONFIG.runSpeed : WORLD_CONFIG.walkSpeed,
              vehicleSpeed: c.player.riding ? Math.min(speed, (VEHICLES[c.player.vehicle ?? "bicycle"] ?? VEHICLES.bicycle!).speed) * (reverse ? -1 : 1) : 0,
            });
            if (guildChanged || honorChanged || plateChanged) {
              m.set(next.playerId, next);
              setNearIds(ids => ids.includes(next.playerId) ? [...ids] : ids);
            }
            if (marriageChanged) redrawMarriage((n) => n + 1);
          }
          else
            m.set(c.player.playerId, {
              ...c.player,
              pos: new THREE.Vector3(c.player.x, 0, c.player.y),
              motionSpeed: WORLD_CONFIG.walkSpeed,
              vehicleSpeed: 0,
              updatedAt: performance.now(),
            });
          refresh();
        } else if (c.type === "remoteMarriage") {
          const r = m.get(c.playerId);
          if (c.playerId === "self") setSelfMarriage(c.marriage);
          else if (r) {
            r.marriage = c.marriage;
            redrawMarriage((n) => n + 1);
          }
        } else if (c.type === "remoteDespawn") {
          m.delete(c.playerId);
          clearPlayerVisuals(c.playerId);
          refresh();
        } else if (c.type === "clearChatVisuals") {
          clearAllVisuals();
        } else if (c.type === "chatBubble" && m.has(c.playerId)) {
          const prevT = bubbleTimers.current.get(c.playerId);
          if (prevT) clearTimeout(prevT);
          setBubbles((prev) => ({ ...prev, [c.playerId]: c.text }));
          bubbleTimers.current.set(
            c.playerId,
            setTimeout(() => {
              bubbleTimers.current.delete(c.playerId);
              setBubbles((prev) => {
                if (!(c.playerId in prev)) return prev;
                const next = { ...prev };
                delete next[c.playerId];
                return next;
              });
            }, c.durationMs ?? 5000),
          );
        } else if (c.type === "playEmote" && m.has(c.playerId)) {
          const prevT = emoteTimers.current.get(c.playerId);
          if (prevT) clearTimeout(prevT);
          setEmotes((prev) => ({ ...prev, [c.playerId]: c.code }));
          emoteTimers.current.set(
            c.playerId,
            setTimeout(() => {
              emoteTimers.current.delete(c.playerId);
              setEmotes((prev) => {
                if (!(c.playerId in prev)) return prev;
                const next = { ...prev };
                delete next[c.playerId];
                return next;
              });
            }, c.durationMs ?? 3000),
          );
        }
      }),
    [bridge, maxNear],
  ); // eslint-disable-line react-hooks/exhaustive-deps -- refresh chỉ đọc ref

  useEffect(() => () => {
    setDynamicGroup("remote-players", []);
    if (outdoors) streetPlayers.walker = streetPlayers.car = streetPlayers.motorbike = 0;
  }, [outdoors]);

  const since = useRef(0);
  useFrame((_, dt) => {
    if ((since.current += dt) >= 1) {
      since.current = 0;
      refresh();
      if (outdoors) Object.assign(streetPlayers, countStreetPlayers(all.current.values()));
    }
    // Cập nhật vị trí thực của người chơi khác trong tầm gần để không đi/lái xuyên qua họ
    const list: DynamicCollider[] = [];
    for (const r of all.current.values()) {
      const dx = r.pos.x - playerPos.x, dz = r.pos.z - playerPos.z;
      if (dx * dx + dz * dz > 625) continue;
      if (r.riding && r.vehicle && HANOI_VEHICLE_FOOTPRINTS[r.vehicle]) {
        const [half, rear, front] = HANOI_VEHICLE_FOOTPRINTS[r.vehicle]!;
        const yaw = r.vehicleYaw ?? 0;
        const mid = (front - rear) / 2;
        list.push({
          kind: "box",
          x: r.pos.x + Math.sin(yaw) * mid,
          z: r.pos.z + Math.cos(yaw) * mid,
          halfL: half,
          halfD: (front + rear) / 2,
          yaw,
          height: VEHICLES[r.vehicle]?.kind === "car" ? 1.65 : 1.2,
        });
      } else {
        list.push({ kind: "circle", x: r.pos.x, z: r.pos.z, r: 0.3, height: 1.65 });
      }
    }
    setDynamicGroup("remote-players", list);
  });
  return (
    <>
      {nearIds.map((id) => {
        const r = all.current.get(id);
        return r ? (
          <RemoteAvatar key={id} r={r} chat={bubbles[id]} emote={emotes[id]} marriage={outdoors ? r.marriage : null} rain={outdoors && rain} night={night} onSelect={select} bridge={bridge}
            spousePosition={outdoors && r.marriage ? () => {
              if (selfMarriage?.spouseId === r.playerId) return playerPos;
              const spouse = all.current.get(r.marriage?.spouseId ?? "");
              return spouse?.marriage?.spouseId === r.playerId ? spouse.pos : undefined;
            } : undefined} />
        ) : null;
      })}
    </>
  );
}
