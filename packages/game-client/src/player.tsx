// Người chơi điều khiển được trong vườn và ngoài phố: WASD/mũi tên (theo hướng camera) hoặc bấm xuống đất để tự đi tới;
// camera CameraControls bám theo (vẫn xoay/zoom được). Vườn: va chạm rào (chỉ ra ngõ qua cổng), nhà, ao, chuồng, gốc khế.
// Phố: va chạm theo OBSTACLES của world.ts (cùng nguồn server dùng), toạ độ bản đồ (x, y) = cảnh (x, z); gửi vị trí qua
// bridge "cityMove" để trang chơi đẩy lên realtime. shortcut: chưa chặn luống ruộng.
import type { WalkView } from "./bridge";
import { useCityActivity } from "./hooks/use-city-activity";
import { FishingRig } from "./hanoi/FishingRig";
import { garageFoot } from "./garage-shed";
import { FARM_KENNEL_FOOT } from "./kennel";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BENCH_CLIP, BICYCLE_CLIP, MOTORBIKE_CLIP, CAR_CLIP, FOOT_CLIP, SIT_CLIP, type AvatarClip } from "./avatar/constants";
import { benchFront, hitsBench, nearestBenchSeat, type BenchSeat } from "./hanoi/hanoi-benches";
import { approachBench, stepBench, type BenchMove } from "./bench-transition";
import { GARDEN_BENCH_SEATS } from "./surroundings";
import { PresetAvatar } from "./avatar/PresetAvatar";
import { VaultHand } from "./avatar/VaultHand";
import { usePlayerPos, usePlayerVehicle } from "./hooks/use-player-pos";
import { bicycleClipShift, useBicycleTransition } from "./hooks/use-bicycle-transition";
import { useRideRequest } from "./hooks/use-ride-request";
import { useFootAnimation, VAULT_PLAYBACK_RATE } from "./hooks/use-foot-animation";
import { RIDE_PHASE, type RealtimeLook } from "@avoria/contracts";
import { NPC_RIDE_SEAT } from "./hanoi/NpcRideDrivers";
import { CONTEXT_ACTION, type GameBridge } from "./bridge";
import { useContextInteraction } from "./hooks/use-context-interaction";
import { LOBBY_BENCH_BASE, PARK_BENCH_HEIGHT } from "./interior/constants";
import { PetCompanion, PetHold, type PetReaction } from "./PetCompanion";
import { useFrame, useThree } from "@react-three/fiber";
import CameraControlsImpl from "camera-controls";
import * as THREE from "three/webgpu";
import {
  AUDIO_CONFIG,
  selectFootstepSound,
  shouldPlayVehicleBrake,
  WORLD_CONFIG,
  RIDE_HANDLING,
  vehicleSpeed,
  interiorWalkable,
  isDrivingInterior,
  DRIVING_GROUND,
  LOBBY_BENCHES,
  YARD_BENCHES,
  INTERIORS,
  drivingGroundWalkable,
  DRIVING_YARDS,
  findInteriorVault,
  sweepHanoiVehicle,
  vehicleYawDelta,
  PLAYER_COLLISION_RADIUS,
  type EmoteCode,
  type VehicleKind,
  type VehicleCode,
  VEHICLES,
  upgradedVehicle,
} from "@avoria/game-config";
import { BicycleMesh, CAR_CLIP_DURATION, CAR_CLIP_STAND, vehicleDriverWheel, vehicleWindshield, driverDoorAngle, driverDoorSounds, driverSeatBlend, vehicleDriverDoor, vehicleRiderSeat } from "./vehicles";
import { ParkedVehicle } from "./vehicles/ParkedVehicle";
import { useContactShadow } from "./ContactShadows";
export { BicycleMesh };
import {
  FARM,
  houseFootprint,
} from "./farm";
import { OverheadBubble } from "./speechBubble";
import { citySurfaceHeight } from "./city-surface";
import { useTireTrails } from "./vehicles/TireTrails";
import { bodyHitsDynamic } from "./dynamic-colliders";
import {
  barnFeet,
  type BarnTiers,
  MOVING_DYNAMIC_GROUPS,
  bodyHitsParkedVehicle,
  cityRoute,
  cityWalkable,
  findCityObstacleVault,
  findFarmVault,
  findPath,
  rerouteWalk,
  solidFences,
  walkable,
} from "./player-walk";
import { RiderRig } from "./rider-rig";
import { LocalDriver } from "./vehicles/DriverArms";
import { useDriverLook } from "./hooks/use-driver-look";
import { LocalRide } from "./LocalRide";
import { useHallSeat } from "./interior/hall-seats";
import { useDrivingTheorySeat } from "./hooks/use-driving-theory-seat";
import { beginPhoto, framePhoto, CAM, DRIVER_VIEW_READY, RIDE_VIEW_COUNT, isCameraTooCloseToAvatar, updatePlayerCamera } from "./player-camera";
import { PlayerGround } from "./PlayerGround";
import { useMobilePlayerInput } from "./hooks/use-mobile-player-input";
import { usePlayerWalkAction } from "./hooks/use-player-walk-action";
import { usePlayerCameraControls } from "./hooks/use-player-camera-controls";
import { useCameraColliders } from "./hooks/use-camera-colliders";
import { farmPropFeet } from "./farm-props";
import { createEngine, playSfx, playSound, preloadSounds } from "./audio/sfx";
import { MOVEMENT_KEYS, useHeldMovementKeys, usePlayerMovementKeys } from "./hooks/use-player-movement-keys";
import { markVehicleMovement, useCityPlayerSync } from "./hooks/use-city-player-sync";
import { walkPace } from "./walk-pace";
import { bodyLean, LEVEL_BODY } from "./vehicles/body-lean";
import { createDrivePadReader, drivingPreferences } from "./hanoi/drive-controls";
import { applyDrift, leavesDriftMarks } from "./hanoi/drift";
import { driveInput, keepOnRamp, moveCityVehicle, VEHICLE_BLOCK } from "./hanoi/vehicle-motion";
import { playVehicleImpact } from "./hanoi/vehicle-impact-audio";
import { cameraShake, signalImpact } from "./hanoi/ambient-effects";
import { frameImpact } from "./hanoi/impact-camera";

// Phố: đi chậm hơn trần server 10% để gói đến dồn (mạng giật) vẫn không vượt quãng cho phép → không bị kéo ngược
const CITY_SPEED = WORLD_CONFIG.walkSpeed * 0.9;

// WASD theo hướng camera (kiểu góc nhìn thứ ba phổ biến): W = đi về phía trước màn hình, A/D = đi ngang; nhân vật
// tự quay mặt theo hướng đi. Camera KHÔNG xoay theo nhân vật quay (đó là thứ gây chóng mặt), chỉ tự về sau lưng
// từ từ khi đi thẳng bằng W một lúc.
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const CAR_CLIP_Y = 0.03;

/** `spawn` [x, z] + `spawnYaw`: chỗ đứng lúc vào cảnh (bỏ trống = giữa sân vườn); `mode` city = ngoài phố. */
export function PlayerController({
  character,
  houseLevel = 1,
  bridge,
  mode = "farm",
  spawn,
  spawnYaw = Math.PI,
  vehicle,
  vehiclePaint,
  vehicleUpgrades,
  vehiclePlate,
  fuelM = Infinity,
  autoRide = false,
  kennel = false,
  hasCar = false,
  selfPlayerId,
  walkingPet,
  petReaction,
  interior,
  interiorRoom = 1,
  freeCam = false,
  rain = false,
  onAvatarReady,
  immediateAvatar,
  night = 0,
  fovDeg,
  walkView,
}: {
  /** Trời đang mưa ngoài phố: người lái xe 2 bánh tự mặc áo mưa. */
  rain?: boolean;
  /** Mã phòng (INTERIORS) khi mode = "interior": va chạm theo phòng đó. */
  interior?: string | null;
  /** Tầng đang đứng (cầu thang mỗi tầng chắn khác nhau). */
  interiorRoom?: number;
  /** Camera tự do (góc từ trên xuống ở lab): nhân vật không kéo/xoay camera theo mình. */
  freeCam?: boolean;
  /** Nhân vật chọn sẵn + màu (GET /characters/me). */
  character?: RealtimeLook;
  onAvatarReady?: () => void;
  immediateAvatar?: boolean;
  night?: number;
  fovDeg?: number;
  walkView?: WalkView;
  houseLevel?: number;
  kennel?: boolean;
  hasCar?: boolean;
  bridge?: GameBridge;
  /** interior = trong phòng (showroom): đi bộ, gửi vị trí như ngoài phố nhưng va chạm theo phòng. */
  mode?: "farm" | "city" | "interior";
  spawn?: [number, number];
  spawnYaw?: number;
  /** Xe đang chọn (đã sở hữu); null/undefined = chưa có xe, phím B không làm gì. */
  vehiclePaint?: import("@avoria/game-config").VehiclePaint;
  /** Cấp nâng cấp xe đang chọn: đổi tốc độ, tăng tốc, phanh, độ bám và hiệu ứng ống xả/má phanh. */
  vehicleUpgrades?: import("@avoria/game-config").VehicleUpgradeLevels;
  vehiclePlate?: string;
  vehicle?: VehicleCode | null;
  /** Số mét còn chạy được; hết thì xe chỉ dắt bộ (vehicleSpeed). */
  fuelM?: number;
  /** Trang thử: chọn xe là ngồi lên luôn, khỏi bấm B. */
  autoRide?: boolean;
  selfPlayerId?: string;
  walkingPet?: { id?: string; species: string; name: string; fedUntil: string | null; walkSpeedBonus: number; clockOffset: number; scale?: number; bestie?: boolean; ownerName?: string | null; accessory?: string | null };
  petReaction?: PetReaction;
}) {
  const hasBicycle = !!vehicle;
  const city = mode !== "farm";
  const indoor = mode === "interior";
  const outdoor = city && !indoor;
  const drivingGround = indoor && isDrivingInterior(interior);
  const [chatBubble, setChatBubble] = useState<string | null>(null);
  const [shipperDuty, setShipperDuty] = useState<{ active: boolean; cargoBoxSkin: string | null; careerTier: number }>({ active: false, cargoBoxSkin: null, careerTier: 0 });
  const shipperSpeed = useRef(Infinity);
  const [emote, setEmote] = useState<EmoteCode | null>(null);
  const chatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const emoteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (chatTimerRef.current) clearTimeout(chatTimerRef.current);
      if (emoteTimerRef.current) clearTimeout(emoteTimerRef.current);
    },
    [],
  );
  useEffect(
    () =>
      bridge?.onCommand((c) => {
        const isSelf = (id: string) =>
          id === "self" || (!!selfPlayerId && id === selfPlayerId);
        if (c.type === "clearChatVisuals") {
          if (chatTimerRef.current) clearTimeout(chatTimerRef.current);
          if (emoteTimerRef.current) clearTimeout(emoteTimerRef.current);
          chatTimerRef.current = null;
          emoteTimerRef.current = null;
          setChatBubble(null);
          setEmote(null);
          setOneShot((o) => (o?.clip === "waving" ? null : o));
          return;
        }
        if (c.type === "shipperDuty") {
          setShipperDuty(c);
        } else if (c.type === "shipperSpeed") {
          shipperSpeed.current = c.limit ?? Infinity;
        } else if (c.type === "chatBubble" && isSelf(c.playerId)) {
          if (chatTimerRef.current) clearTimeout(chatTimerRef.current);
          setChatBubble(c.text);
          chatTimerRef.current = setTimeout(() => {
            chatTimerRef.current = null;
            setChatBubble(null);
          }, c.durationMs ?? 5000);
        } else if (c.type === "playEmote" && isSelf(c.playerId)) {
          if (c.code === "sit" && !interior && !ridingRef.current) {
            const near = nearestBenchSeat(pos.x, pos.z, undefined, cityRef.current ? undefined : GARDEN_BENCH_SEATS);
            if (near) sitDown(near);
          }
          if (emoteTimerRef.current) clearTimeout(emoteTimerRef.current);
          setEmote(c.code);
          // Replay even when two consecutive events have the same emote code.
          setOneShot((o) =>
            c.code === "wave"
              ? { clip: "waving", n: (o?.n ?? 0) + 1 }
              : o?.clip === "waving"
                ? null
                : o,
          );
          emoteTimerRef.current = setTimeout(() => {
            emoteTimerRef.current = null;
            setEmote(null);
          }, c.durationMs ?? 3000);
        } else if (c.type === "sitBench" && !cityRef.current && !interior && !ridingRef.current) {
          sitDown(c.seat);
        } else if (c.type === "cycleRideView") {
          if (cityRef.current) rideView.current = (rideView.current + 1) % RIDE_VIEW_COUNT;
        }
      }),
    [bridge, interior, selfPlayerId],
  );
  // Ngồi bàn Cung Giải Trí: nhân vật vào ghế, khoá đi lại, rời bàn thì đứng lại chỗ cũ
  const seat = useHallSeat(indoor ? selfPlayerId : undefined);
  // Ghế đá ngoài phố hoặc trước cổng vườn: đi tới trước ghế → quay lưng vào ghế → ngồi xuống;
  // Khi ngồi phát nhịp thở, có lệnh đi/nhảy thì đứng dậy trước.
  const [bench, setBench] = useState<BenchSeat | null>(null);
  const benchRef = useRef(bench);
  benchRef.current = bench;
  const [benchPhase, setBenchPhase] = useState<"down" | "up" | null>(null);
  const benchMove = useRef<({ seat: BenchSeat; front: THREE.Vector3 } & BenchMove) | null>(null);
  const sitDown = (seat: BenchSeat) => {
    if (benchRef.current || benchMove.current) return;
    // đứng cách ghế một quãng đúng bằng quãng hông lùi lại trong clip, nên bàn chân không trượt khi ngồi
    const spot = benchFront(seat);
    const front = new THREE.Vector3(spot.x, 0, spot.z);
    const ok = okRef.current;
    const route = ok(front.x, front.z) ? findPath(pos, front, ok, null) : null;
    if (!route) return void bridge?.emit({ type: "notice", message: "Không đi tới được ghế này" });
    target.current = null;
    walkRoute.current = route.slice(1);
    benchMove.current = { seat, front, stage: "walk", seconds: 0 };
    target.current = route[0] ?? front;
  };
  const theorySeat = useDrivingTheorySeat(bridge, interior);
  useEffect(() => {
    if (!city) {
      setBench(null);
    }
  }, [city]);
  const seatRef = useRef(seat);
  seatRef.current = seat;
  const standAt = useRef<THREE.Vector3 | null>(null);
  const ride = useRideRequest(bridge, city, vehicle, autoRide);
  const { riding, ridingRef, setRiding } = ride;
  const cityRef = useRef(city);
  cityRef.current = city;
  // mã mẫu xe (giá/tốc độ/hình) và loại xe (chỗ ngồi, tay lái, cảm giác lái)
  const activeCode: VehicleCode = vehicle ?? "bicycle";
  const tune = useMemo(() => upgradedVehicle(VEHICLES[activeCode] ?? VEHICLES.bicycle!, vehicleUpgrades), [activeCode, vehicleUpgrades]);
  const activeVehicle: VehicleKind = VEHICLES[activeCode]?.kind ?? "bicycle";
  useEffect(() => {
    if (!city) return;
    // còi xe máy/ô tô, chuông xe đạp; NPC phố nghe sự kiện horn để nói câu ngắn
    const honk = () => {
      if (!ridingRef.current) return;
      if (activeVehicle === "bicycle") playSound("veh_bell");
      else playSfx("horn");
      bridge?.emit({ type: "horn" });
    };
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.code !== "KeyH" || e.repeat || (el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable))) return;
      honk();
    };
    window.addEventListener("keydown", onKey);
    const off = bridge?.onCommand((c) => { if (c.type === "honk") honk(); });
    return () => { window.removeEventListener("keydown", onKey); off?.(); };
  }, [activeVehicle, bridge, city]);
  // tiếng máy theo tốc độ khi đang lái ngoài phố, mỗi dòng xe một màu tiếng (xe đạp im)
  const engine = useRef<ReturnType<typeof createEngine> | null>(null);
  const lastBrakeSound = useRef(-Infinity);
  const footstepMoving = useRef(false);
  const pace = useRef(0);
  // Hướng đang đi bằng phím hoặc cần; đi tới điểm bấm thì để 0 vì đã tự chậm trước đích
  const glide = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => {
    preloadSounds(["step_dirt", "step_road", "step_wood", "veh_start", "veh_brake", "door_open", "door_close"]);
  }, []);
  useEffect(() => {
    if (!city || !riding) return;
    const e = (engine.current = createEngine(activeCode));
    return () => { e.stop(); engine.current = null; };
  }, [city, riding, activeCode]);
  // Xe 2 bánh dùng chung động tác nhấc chân qua yên của xe đạp; ô tô đã tách cửa lái thì mở cửa bước vào, xe khác lên thẳng
  const riderSeat = vehicleRiderSeat(activeCode);
  const carDoor = activeVehicle === "car" ? vehicleDriverDoor(activeCode) : null;
  const bicycleMode = mode === "city" && hasBicycle && (activeVehicle !== "car" || !!carDoor);
  const bicycle = useBicycleTransition(bicycleMode, activeCode, setRiding, carDoor?.stand);
  const doorAngle = useRef(0);
  const doorTime = useRef(0);
  const doorSoundTime = useRef(0);
  const avatarGroup = useRef<THREE.Group>(null);
  const { transition: rideTransition, parked: parkedBicycle } = bicycle;
  const foot = useFootAnimation(mode);
  ride.dismount.current = () => {
    bicycle.toggle(ridingRef.current, false);
  };
  // Động tác 1 lần do HUD yêu cầu (gieo/tưới…); bước đi là huỷ
  // n tăng mỗi lệnh: bấm cùng thao tác 2 lần liên tiếp vẫn diễn lại từ đầu
  const [oneShot, setOneShot] = useState<{
    clip: AvatarClip;
    n: number;
  } | null>(null);
  const faceTo = useRef<[number, number] | null>(null);
  const controls = useThree(
    (s) => s.controls,
  ) as unknown as CameraControlsImpl | null;
  const freeCamRef = useRef(freeCam);
  freeCamRef.current = freeCam;
  const body = useRef<THREE.Group>(null);
  const shadowGround = useRef(0);
  useContactShadow(body, riding ? activeVehicle : undefined, shadowGround);
  const playerPos = usePlayerPos();
  const playerVehicle = usePlayerVehicle();
  const pos = useMemo(
    () =>
      spawn
        ? new THREE.Vector3(spawn[0], 0, spawn[1])
        : new THREE.Vector3(...FARM.spawn),
    [],
  ); // eslint-disable-line react-hooks/exhaustive-deps -- chỉ lấy chỗ đứng lúc vào cảnh
  useLayoutEffect(() => {
    // Cổng đọc vị trí trước frame đầu, tránh tự mở lại cửa khi vừa quay về phố.
    playerPos.copy(pos);
    playerPos.moved = false;
  }, [playerPos, pos]);
  const target = useRef<THREE.Vector3 | null>(null);
  const walkRoute = useRef<THREE.Vector3[]>([]); // các điểm rẽ còn lại khi bấm đất ngoài phố
  // Đi theo tuyến bấm đất mà bị chặn (chỗ hẹp, nhân vật lệch khỏi tuyến đã soát một nhịp): tính lại đường từ chỗ đứng.
  // Chỉ tính lại khi đã nhích đi từ chỗ tính lần trước, kẻ nào đứng nguyên một chỗ mà tính lại mãi;
  // đi tới ghế để ngồi hay đi theo thao tác thì giữ y như cũ (vướng là bỏ).
  const reroutedAt = useRef<THREE.Vector3 | null>(null);
  const reroute = () => {
    if (!outdoor || walk.current || benchMove.current || !target.current) return false;
    if ((reroutedAt.current?.distanceToSquared(pos) ?? Infinity) < 0.0025) return false;
    const again = rerouteWalk(pos, target.current, walkRoute.current, (a, b) => cityRoute(a, b, routeOk));
    if (!again) return false;
    target.current = again[0]!;
    walkRoute.current = again.slice(1);
    reroutedAt.current = pos.clone();
    return true;
  };
  const held = useHeldMovementKeys();
  const readGamepad = useMemo(createDrivePadReader, []);
  const [moving, setMoving] = useState(false);
  const run = useRef(false); // đang giữ Shift
  const [running, setRunning] = useState(false);
  // Lái xe: vận tốc có dấu (m/s, âm = lùi) và độ nghiêng thân xe (rad)
  const rideV = useRef(0);
  const throttle = useRef(0);
  const rideView = useRef(0);
  const viewBlend = useRef(0);
  const firstPersonRef = useRef(false);
  const hideBody = useRef(false);
  const windshield = useRef<THREE.Object3D>(null);
  const driverWheel = vehicleDriverWheel(activeCode);
  const [inCabin, setInCabin] = useState(false);
  const driverActive = inCabin && riding && !rideTransition && !freeCam && !!driverWheel;
  const driverLook = useDriverLook(bridge, driverActive, ride.requestRide);
  const windshieldPosition = vehicleWindshield(activeCode);
  const closedCar = activeVehicle === "car" && !vehicleRiderSeat(activeCode).visible;
  const drift = useRef({ handbrake: 0, slip: 0 });
  // tay lái: tiến dần tới hướng bấm A/D thay vì bẻ ngoặt ngay
  const steer = useRef(0);
  const suspension = useRef<THREE.Group>(null);
  const leanState = useRef(LEVEL_BODY);
  const lean = useRef(0);
  const wantLean = useRef(0);
  const yaw = useRef(spawnYaw); // mặc định quay mặt về phía nhà (-z) lúc vào
  const mountedCode = useRef<VehicleCode | null>(null);
  const { sendPosition, syncCam, correctionOffset } = useCityPlayerSync(bridge, city, pos, yaw, rideV, target, setRiding, drivingGround && autoRide, drivingGround ? undefined : mountedCode);
  const { npcRideRef, npcPassenger, fishing } = useCityActivity(bridge, outdoor, () => {
    setMoving(false);
    target.current = null;
    standAt.current = null;
    walkRoute.current = [];
    if (benchRef.current) {
      benchRef.current = null;
      setBench(null);
    }
    benchMove.current = null;
    setBenchPhase(null);
  }, (ride) => {
    if (ride.pose) {
      pos.set(ride.pose.x, 0, ride.pose.y);
      yaw.current = ride.pose.yaw;
      syncCam.current = true;
    }
    if (ride.phase === RIDE_PHASE.RIDING) rideView.current = 0;
  });
  const fishingView = outdoor && !riding && !npcPassenger ? fishing : null;
  const room = indoor && interior ? INTERIORS[interior] : undefined;
  const benchHeight = drivingGround
    ? PARK_BENCH_HEIGHT + (interior === DRIVING_GROUND.code ? LOBBY_BENCH_BASE : 0)
    : city ? undefined : 0.51;
  const seats = !city ? GARDEN_BENCH_SEATS : outdoor ? undefined
    : interior === DRIVING_GROUND.code ? LOBBY_BENCHES
    : room?.kind === DRIVING_GROUND.kind && room.yard ? YARD_BENCHES[room.yard] : [];
  useContextInteraction(bridge, () => {
    if (!bridge || riding || rideTransition || npcPassenger || fishingView || theorySeat || bench || benchMove.current) return null;
    const near = nearestBenchSeat(pos.x, pos.z, undefined, seats);
    return near && {
      id: `bench:${near.x}:${near.z}`,
      kind: CONTEXT_ACTION.SIT,
      distance: Math.hypot(pos.x - near.x, pos.z - near.z),
      activate: () => outdoor ? bridge.emit({ type: "requestEmote", code: "sit" }) : sitDown(near),
    };
  });
  const renderPosition = useMemo(() => new THREE.Vector3(), []);
  const cameraSurfaceHeight = useRef(0);
  const cameraRideSpeed = useRef(0);
  const cameraReset = useRef(false);
  const cameraOrigin = useMemo(() => new THREE.Vector3(), []);
  const cameraTarget = useMemo(() => new THREE.Vector3(), []);
  const sinceDrag = useRef(Infinity); // giây kể từ lần người chơi kéo xoay camera
  const forwardFor = useRef(0); // giây đã giữ riêng W
  // cây táo/cam chỉ chặn đường khi đã trồng (chưa mua thì chỗ đó là cỏ trống); unlocked xác định vị trí biển MUA
  const [orchard, setOrchard] = useState("");
  const [barnTiers, setBarnTiers] = useState<BarnTiers>({});
  const [unlockedPlots, setUnlockedPlots] = useState<number | undefined>(undefined);
  useEffect(() => bridge?.onCommand((c) => {
    if (c.type === "setFarm") {
      setOrchard(c.trees.filter((t) => t.owned && t.code in FARM.orchard).map((t) => t.code).join());
      setUnlockedPlots(c.unlocked);
    }
    if (c.type === "setBarns")
      setBarnTiers(Object.fromEntries(c.barns.map((b) => [b.type, b.tier])) as BarnTiers);
  }), [bridge]);
  // vật cản theo cấp nhà hiện tại (nhà to thêm khi nâng cấp)
  const rects = useMemo(
    () => [
      ...houseFootprint(houseLevel), ...farmPropFeet(houseLevel), ...barnFeet(barnTiers), garageFoot(hasCar), ...(kennel ? [FARM_KENNEL_FOOT] : []),
      ...(orchard ? orchard.split(",") : []).map((code) => {
        const [x, , z] = FARM.orchard[code]!;
        return [x - 0.4, z - 0.4, x + 0.4, z + 0.4] as [number, number, number, number];
      }),
    ],
    [houseLevel, kennel, hasCar, orchard, barnTiers],
  );
  const fences = useMemo(() => solidFences(houseLevel), [houseLevel]);
  const terrainOk = indoor
    ? (x: number, z: number) =>
      drivingGround && ridingRef.current
        ? drivingGroundWalkable({ x, y: z }, activeCode, interior ?? undefined)
        : interiorWalkable(interior ?? "", { x, y: z }, PLAYER_COLLISION_RADIUS, interiorRoom) &&
          !bodyHitsDynamic(x, z, PLAYER_COLLISION_RADIUS)
    : city
    ? (x: number, z: number) => cityWalkable(x, z) && !hitsBench(x, z)
    : (x: number, z: number) => walkable(x, z, rects, fences, false, houseLevel, unlockedPlots) && !hitsBench(x, z, GARDEN_BENCH_SEATS);
  // Xe của mình đỗ lại sau khi xuống xe là vật cản (đang lên/xuống hoặc đang cầm lái thì không tính)
  const parkedCar = !riding && !rideTransition && parkedBicycle ? { ...parkedBicycle, code: activeCode } : null;
  const ok = parkedCar
    ? (x: number, z: number) => !bodyHitsParkedVehicle(x, z, parkedCar) && terrainOk(x, z)
    : terrainOk;
  // Tính đường bấm đất dài ngoài phố bỏ qua xe/người đang chạy (họ sẽ rời chỗ), vẫn né đồ tĩnh và NPC đứng cố định
  const routeOk = outdoor
    ? (x: number, z: number) =>
      cityWalkable(x, z, MOVING_DYNAMIC_GROUPS) &&
      !hitsBench(x, z) &&
      !(parkedCar && bodyHitsParkedVehicle(x, z, parkedCar))
    : ok;
  const okRef = useRef(ok);
  okRef.current = ok;
  const { walk, onRoute, arrived, stuckFor, finishWalk } = usePlayerWalkAction(bridge, pos, target, okRef, faceTo, setOneShot);
  const carCode = activeVehicle === "car" ? activeCode : undefined;
  const tires = useTireTrails(body, riding && !rideTransition ? carCode : undefined);
  const carZoom = usePlayerCameraControls({ carCode, controls, bridge, city, outdoor, riding, freeCam, walkView, rideView, cameraReset, cameraSurfaceHeight, pos, yaw });
  const cameraCollision = useCameraColliders(controls, houseLevel, outdoor, freeCam || (!outdoor && riding));
  const { walkPad, drivePad: pad } = useMobilePlayerInput(bridge, controls, riding, outdoor, !drivingGround && !freeCam, sinceDrag, !!carCode);
  usePlayerMovementKeys(held, run, target, walkRoute, foot.requested, riding, outdoor && !!carCode, () => {
    if (!freeCam && !bridge?.photo && !fishingView && !npcRideRef.current && !rideTransition &&
        !seatRef.current && !theorySeat && !benchMove.current) {
      bridge?.emit({ type: "movementIme" });
    }
  });

  const restorePhoto = useRef<(() => void) | null>(null);
  useLayoutEffect(() => () => {
    restorePhoto.current?.();
    restorePhoto.current = null;
  }, []);
  useFrame(({ camera, scene, clock }, dt) => {
    let photo = bridge?.photo;
    if (photo && (indoor || target.current || fishingView || npcRideRef.current || rideTransition || Math.abs(rideV.current) > 0.05)) {
      photo.cancel("Hãy dừng hẳn ở vườn hoặc ngoài phố trước khi chụp ảnh.");
      photo = null;
    }
    if (!photo && restorePhoto.current) {
      restorePhoto.current();
      restorePhoto.current = null;
      cameraCollision.reset();
    }
    if (photo) {
      held.current.clear();
      pad.current = null;
      walkPad.current = null;
      foot.requested.current = false;
    }
    playerPos.moved = false;
    playerVehicle.code = null;
    scene.userData.streetCanopyTarget = undefined;
    if (fishingView && !npcRideRef.current) {
      // Flush the last step onto the deck even if the previous movement was throttled.
      sendPosition(controls?.azimuthAngle ?? 0, false);
      held.current.clear();
      foot.requested.current = false;
      target.current = null;
      pad.current = null;
      walkPad.current = null;
      if (avatarGroup.current) {
        avatarGroup.current.visible = true;
        avatarGroup.current.position.set(0, 0, 0);
      }
      if (body.current) body.current.position.set(pos.x, citySurfaceHeight(pos.x, pos.z), pos.z);
      return;
    }
    const npcRide = outdoor ? npcRideRef.current : null;
    if (npcRide) {
      held.current.clear();
      pad.current = null;
      walkPad.current = null;
      if (npcRide.pose) {
        const { x, y, yaw: nextYaw } = npcRide.pose;
        pos.x = THREE.MathUtils.damp(pos.x, x, 20, dt);
        pos.z = THREE.MathUtils.damp(pos.z, y, 20, dt);
        const turn = nextYaw - yaw.current;
        yaw.current += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-20 * dt));
      }
      playerPos.copy(pos);
      const surfaceHeight = citySurfaceHeight(pos.x, pos.z);
      shadowGround.current = surfaceHeight;
      if (body.current) {
        body.current.position.set(pos.x, surfaceHeight, pos.z);
        body.current.rotation.set(0, yaw.current, 0);
      }
      avatarGroup.current?.position.set(0, npcPassenger ? NPC_RIDE_SEAT.y : 0, npcPassenger ? NPC_RIDE_SEAT.z : 0);
      const passengerKind = VEHICLES[npcRide.passengerVehicle ?? ""]?.kind ?? "motorbike";
      if (avatarGroup.current) avatarGroup.current.visible = passengerKind !== "car";
      if (controls && !freeCamRef.current) updatePlayerCamera({
        controls, camera, pos, surfaceHeight, cameraSurfaceHeight, city, outdoor,
        riding: npcPassenger, activeVehicle: passengerKind, windshield: null, yaw: yaw.current, speed: 0, cameraRideSpeed,
        moved: !!npcRide.pose, held: held.current, rideView, viewBlend, firstPersonRef,
        syncCam, sinceDrag, forwardFor, fovDeg, walkView, dt,
      });
      if (controls && !freeCamRef.current && !firstPersonRef.current) {
        cameraOrigin.set(pos.x, surfaceHeight + CAM.height, pos.z);
        scene.userData.streetCanopyTarget = cameraOrigin;
      }
      return;
    }
    const px = pos.x,
      pz = pos.z;
    // Có lệnh đi/nhảy/lên xe: đang ngồi ghế thì đứng dậy trước rồi mới làm; đang quay lưng vào ghế thì thôi không ngồi
    const benchInput =
      held.current.size > 0 || !!target.current || foot.requested.current || !!pad.current || !!walkPad.current || ridingRef.current;
    if (theorySeat) {
      walkRoute.current.length = 0;
      walkPad.current = null;
      foot.requested.current = false;
    }
    if (benchRef.current && benchInput) {
      const left = benchRef.current;
      benchRef.current = null;
      setBench(null);
      foot.requested.current = false;
      // lên xe thì rời ghế ngay (clip lên xe tự diễn); còn lại diễn clip đứng dậy, gốc đứng yên tại chỗ
      if (ridingRef.current || rideTransition) setBenchPhase(null);
      else {
        benchMove.current = { seat: left, front: pos.clone(), stage: "up", seconds: 0 };
        setBenchPhase("up");
      }
    } else if (benchMove.current?.stage === "turn" && benchInput) benchMove.current = null;
    const sitting = seatRef.current ?? theorySeat;
    if (sitting) {
      standAt.current ??= pos.clone();
      pos.set(sitting.x, 0, sitting.z);
      yaw.current = sitting.yaw;
      held.current.clear();
      target.current = null;
    } else if (standAt.current) {
      pos.copy(standAt.current);
      standAt.current = null;
    }
    // đang quay lưng vào ghế / ngồi xuống / đứng dậy: khoá đi bộ tại chỗ
    const benchLock = !!benchMove.current && benchMove.current.stage !== "walk";
    const oldYaw = yaw.current;
    const oldSpeed = rideV.current;
    const mount = foot.action ? null : ride.takeReadyRequest();
    if (mount?.instant) setRiding(true);
    else if (mount) bicycle.toggle(ridingRef.current, true);
    const { transition, brakeKeys, started, blocked } = bicycle.advance(pos, oldYaw, ridingRef.current, rideV.current);
    if (started && transition?.mount) yaw.current = transition.bike.yaw;
    if (blocked) notifyBlockedExit();
    if (started && transition) bridge?.emit({ type: "vehicleTransition", transition: { vehicle: transition.vehicle, mount: transition.mount, side: transition.side, pose: { x: transition.bike.x, y: transition.bike.z, yaw: vehicleYawDelta(0, transition.bike.yaw) } } });
    if (started) setOneShot(null);
    doorTime.current = started ? 0 : doorTime.current + dt;
    // Tiếng cửa theo nhịp clip, mỗi mốc một tiếng; frame bắt đầu lên/xuống đếm từ 0
    if (transition && carDoor)
      for (const sound of driverDoorSounds(transition.mount, started ? 0 : doorSoundTime.current, doorTime.current, carDoor))
        playSound(sound);
    doorSoundTime.current = doorTime.current;
    const exitSide = transition?.side ?? 1;
    doorAngle.current = transition && carDoor ? exitSide * driverDoorAngle(transition.mount, doorTime.current, carDoor) : 0;
    if (avatarGroup.current) {
      // Clip gốc bước về bên trái; đối xứng khi lối xuống nằm bên phải.
      avatarGroup.current.scale.x = exitSide;
      if (transition && carDoor) {
        const blend = driverSeatBlend(transition.mount, doorTime.current);
        const [seatX, seatY, seatZ] = carDoor.seatShift ?? [0, 0, 0];
        avatarGroup.current.position.set(
          THREE.MathUtils.lerp(exitSide * (carDoor.stand[0] - CAR_CLIP_STAND[0]), seatX, blend),
          CAR_CLIP_Y + seatY * blend,
          THREE.MathUtils.lerp(carDoor.stand[1] - CAR_CLIP_STAND[1], seatZ, blend),
        );
      } else if (transition) {
        avatarGroup.current.position.set(exitSide * bicycleClipShift(activeCode, transition.mount, doorTime.current), 0, 0);
      } else {
        const seat = ridingRef.current ? riderSeat : null;
        avatarGroup.current.position.set(seat?.x ?? 0, seat?.y ?? 0, seat?.z ?? 0);
      }
    }
    const canJump = !ridingRef.current && !transition && !sitting && !benchLock && !benchRef.current;
    let airAction = canJump ? foot.action : null;
    if (foot.action && !canJump) foot.finish(pos, () => false);
    if (foot.requested.current && canJump && !airAction && !oneShot) {
      const from = { x: pos.x, y: pos.z };
      const forward = { x: Math.sin(oldYaw), y: Math.cos(oldYaw) };
      // Bấm nhảy trước vật cản thấp ở cả 3 cảnh (trong nhà, ngoài phố, vườn) đều lộn qua được nếu sau vật còn chỗ đáp
      let vault = null;
      if (indoor) {
        const plan = findInteriorVault(interior ?? "", from, forward, interiorRoom);
        if (plan && ok(plan.landing.x, plan.landing.y)) vault = { ...plan, serverVault: false };
      } else if (city) {
        vault = findCityObstacleVault(from, forward, parkedCar);
      } else {
        vault = findFarmVault(from, forward, rects, fences, houseLevel, unlockedPlots);
      }
      airAction = foot.start(pos, vault, running);
      if (vault) sendPosition(controls?.azimuthAngle ?? 0, false, "start");
    }
    const inAir = !!airAction;
    const jumpingForward = airAction?.direction;
    const walkInput = canJump ? walkPad.current : null;
    const wantsRun = airAction?.running ?? (run.current || !!walkInput?.running);
    foot.requested.current = false;
    if (!ridingRef.current || !city || indoor) mountedCode.current = null;
    else if (mountedCode.current !== activeCode) {
      const pose = { x: pos.x, y: pos.z, yaw: oldYaw };
      if (sweepHanoiVehicle(pose, pose, activeCode).hit) {
        setRiding(false);
      } else {
        mountedCode.current = activeCode;
        if (VEHICLES[activeCode]?.energy === "petrol") playSound("veh_start");
      }
    }
    const onRaised = outdoor && ridingRef.current && citySurfaceHeight(pos.x, pos.z) > RIDE_HANDLING.raisedAbove;
    const citySpeed = ridingRef.current
      ? Math.min(
          vehicleSpeed(activeCode, fuelM, VEHICLES, vehicleUpgrades),
          outdoor ? shipperSpeed.current : Infinity,
          onRaised ? RIDE_HANDLING.sidewalkSpeed : Infinity,
        )
      : wantsRun
        ? WORLD_CONFIG.runSpeed * 0.9
        : CITY_SPEED * (1 + (!indoor && walkingPet?.fedUntil && Date.parse(walkingPet.fedUntil) > Date.now() + walkingPet.clockOffset
          ? walkingPet.walkSpeedBonus : 0));
    const step =
      Math.min(dt, 0.05) *
      (city
        ? citySpeed
        : wantsRun
          ? WORLD_CONFIG.runSpeed
          : WORLD_CONFIG.walkSpeed);
    const dir = new THREE.Vector3();
    let stepNow = step;
    let braking = 0;
    const gamepad = readGamepad(!photo && city && ridingRef.current && !transition && !freeCam);
    if (gamepad?.view) rideView.current = (rideView.current + 1) % RIDE_VIEW_COUNT;
    if (gamepad?.horn) bridge?.send({ type: "honk" });
    const drivePad = pad.current ?? (gamepad?.turn || gamepad?.throttle ? gamepad : undefined);
    const driving =
      !transition && !inAir && city && ridingRef.current && (held.current.size > 0 || !!drivePad || Math.abs(rideV.current) > 0.05);
    const canDrift = driving && outdoor && !!carCode && !brakeKeys;
    if (!canDrift) drift.current.handbrake = drift.current.slip = 0;
    if (transition || inAir) {
      rideV.current = 0;
      steer.current = 0;
      wantLean.current = 0;
      target.current = null;
      if (jumpingForward) dir.copy(jumpingForward);
    } else if (driving) {
      const keys = brakeKeys ?? held.current;
      const input = driveInput(keys, rideV.current, steer.current, oldYaw, citySpeed, activeVehicle === "car", dt, brakeKeys ? undefined : drivePad, tune);
      const travel = canDrift
        ? applyDrift(drift.current, input, oldSpeed, keys.has("Space") || !!pad.current?.drift, dt)
        : input.yaw;
      braking = input.brakeDeceleration;
      if (braking > 0) {
        const now = performance.now();
        if (shouldPlayVehicleBrake(rideV.current, input.brakeDeceleration, now - lastBrakeSound.current)) {
          lastBrakeSound.current = now;
          playSound("veh_brake");
        }
      }
      rideV.current = input.velocity;
      engine.current?.setSpeed(input.velocity, citySpeed);
      yaw.current = input.yaw;
      throttle.current = input.throttle;
      steer.current = input.steering;
      wantLean.current = input.lean;
      if (input.distance > 0) {
        dir.set(Math.sin(travel) * Math.sign(input.velocity), 0, Math.cos(travel) * Math.sign(input.velocity));
        stepNow = input.distance;
      }
    } else {
      if (!ridingRef.current) rideV.current = 0;
      steer.current = 0;
      wantLean.current = 0;
      if (!benchLock)
        for (const k of held.current) {
          if (k === "Space") continue;
          const [x, z] = MOVEMENT_KEYS[k]!;
          dir.x += x;
          dir.z += z;
        }
      if (walkInput) {
        dir.x += walkInput.x;
        dir.z += walkInput.z;
        target.current = null;
        walkRoute.current = [];
      }
      if (dir.lengthSq() > 0)
        dir.normalize().applyAxisAngle(UP_AXIS, controls?.azimuthAngle ?? 0);
    }
    if (dir.lengthSq() === 0 && target.current && !benchLock) {
      dir.subVectors(target.current, pos).setY(0);
      // tới nơi thì dừng luôn, không bước thêm 1 bước lố
      if (dir.length() < 0.1) {
        // đang đi theo đường tìm được: chạm điểm rẽ thì sang điểm kế, chạm điểm cuối mới là tới nơi
        const w = walk.current && onRoute(walk.current) ? walk.current : null;
        if (w && w.cur === w.goal) arrived.current = true;
        // bấm đất ngoài phố: đi tiếp điểm rẽ của đường vòng (walkRoute)
        const next = w
          ? w.route.length
            ? w.route.shift()!
            : null
          : (walkRoute.current.shift() ?? null);
        if (w) w.cur = next;
        target.current = next;
        if (next) dir.subVectors(next, pos).setY(0).normalize();
        else dir.set(0, 0, 0);
      } else dir.normalize();
    }
    const go = dir.lengthSq() > 0;
    let gliding = false;
    if (canJump && !inAir) {
      const last = target.current && !walkRoute.current.length && !walk.current?.route.length ? target.current : null;
      pace.current = walkPace(pace.current, go, Math.min(dt, 0.05), last ? Math.hypot(last.x - pos.x, last.z - pos.z) : undefined);
      if (go) {
        if (target.current) glide.set(0, 0, 0);
        else glide.copy(dir);
      }
      else gliding = pace.current > 0 && glide.lengthSq() > 0;
      stepNow *= pace.current;
    } else if (!inAir) pace.current = 0;
    let contactSpeed: number | undefined;
    if (go && mountedCode.current) {
      const from = { x: pos.x, y: pos.z, yaw: oldYaw };
      const turn = vehicleYawDelta(oldYaw, Math.atan2(dir.x, dir.z));
      const maxTurn = Math.min(dt, 0.05) * RIDE_HANDLING.turnRate[activeVehicle === "car" ? "car" : "twoWheels"];
      const want = driving ? yaw.current : oldYaw + Math.max(-maxTurn, Math.min(maxTurn, turn));
      const curb = driving && !onRaised && Math.abs(rideV.current) > RIDE_HANDLING.curbClimbSpeed;
      const to = { x: pos.x + dir.x * stepNow, y: pos.z + dir.z * stepNow, yaw: want };
      const motion = moveCityVehicle(from, to, mountedCode.current, curb);
      pos.set(motion.pose.x, 0, motion.pose.y);
      yaw.current = motion.pose.yaw;
      const speedBefore = Math.abs(rideV.current);
      // Xe nền cần tốc độ có dấu trước va chạm để kích hoạt STR-08 ngay cả khi xe đã dừng.
      if ("npcContact" in motion && motion.npcContact) {
        contactSpeed = rideV.current;
        correctionOffset.set(0, 0, 0);
      }
      // Lốp nâng cấp chỉ bớt phần tốc mất khi cán vỉa, va vật cản vẫn dừng như cũ.
      rideV.current *= motion.blockedBy === VEHICLE_BLOCK.CURB
        ? 1 - (1 - motion.speedScale) * tune.curbLossMul
        : motion.speedScale;
      if (motion.blockedBy && speedBefore - Math.abs(rideV.current) >= 1) {
        if (motion.blockedBy === VEHICLE_BLOCK.OBSTACLE) {
          playVehicleImpact();
          signalImpact(playerVehicle, speedBefore, clock.elapsedTime);
        }
        markVehicleMovement("client", {
          reason: motion.blockedBy, x: from.x, z: from.y, vehicle: mountedCode.current,
          beforeKmh: speedBefore * 3.6, afterKmh: Math.abs(rideV.current) * 3.6,
        });
      }
      if (motion.speedScale === 0) target.current = null;
    } else if (go) {
      const subSteps = stepNow > 0.3 ? Math.ceil(stepNow / 0.25) : 1;
      const sub = stepNow / subSteps;
      for (let s = 0; s < subSteps; s++) {
        const nx = pos.x + dir.x * sub, nz = pos.z + dir.z * sub;
        if (!ok(pos.x, pos.z) || ok(nx, nz)) pos.set(nx, 0, nz);
        else if (ok(nx, pos.z)) pos.x = nx;
        else if (ok(pos.x, nz)) pos.z = nz;
        // đi theo tuyến bấm đất ngoài phố: tính lại từ chỗ đứng rồi đi tiếp bước này
        else if (reroute()) {
          dir.subVectors(target.current!, pos).setY(0).normalize();
          s--;
        } else {
          target.current = null;
          // đâm vào tường: xe khựng lại
          rideV.current = 0;
          break;
        }
      }
      if (ridingRef.current && interior === DRIVING_YARDS.B.code)
        pos.z = keepOnRamp({ x: px, y: pz }, { x: pos.x, y: pos.z, yaw: yaw.current }, activeCode).y;
      // Đi bộ hoặc đi tự động theo điểm bấm thì quay mặt theo hướng di chuyển; lái xe phím đã tự xoay bằng A/D
      if (!driving) {
        const want = Math.atan2(dir.x, dir.z);
        yaw.current +=
          Math.atan2(Math.sin(want - yaw.current), Math.cos(want - yaw.current)) *
          Math.min(1, dt * 10);
      }
    }
    if (gliding) {
      const nx = pos.x + glide.x * stepNow, nz = pos.z + glide.z * stepNow;
      if (ok(nx, nz)) pos.set(nx, 0, nz);
      else pace.current = 0;
    }
    // kẹt (đi ~0,6 giây không nhích được bao nhiêu) thì bỏ target → huỷ bên dưới
    if (walk.current && onRoute(walk.current) && !benchLock) {
      stuckFor.current =
        Math.hypot(pos.x - px, pos.z - pz) < step * 0.2
          ? stuckFor.current + dt
          : 0;
      if (stuckFor.current > 0.6) target.current = null;
    }
    // target bị bỏ: chạm đích thật thì làm, còn bấm phím/bấm chỗ khác/kẹt thì huỷ
    if (walk.current && !onRoute(walk.current)) finishWalk(arrived.current);
    const toBench = benchMove.current;
    if (toBench?.stage === "walk") {
      const { front } = toBench;
      const following =
        target.current === front ||
        (!!target.current && walkRoute.current.at(-1) === front);
      const progressed = Math.hypot(pos.x - px, pos.z - pz) >= step * 0.2;
      if (
        !approachBench(
          toBench,
          dt,
          following,
          progressed,
          Math.hypot(pos.x - front.x, pos.z - front.z),
        )
      ) {
        benchMove.current = null;
        if (following) {
          target.current = null;
          walkRoute.current = [];
        }
      } else if (!following && ok(front.x, front.z)) pos.copy(front);
    } else if (toBench) {
      if (rideTransition) {
        benchMove.current = null;
        setBenchPhase(null);
      } else {
        // mới bước vào nhịp ngồi xuống thì bật clip; xong clip ngồi = ngồi hẳn, xong clip đứng = đi tiếp
        const before = toBench.stage;
        const done = stepBench(toBench, dt, yaw, toBench.seat.yaw);
        if (before === "turn" && toBench.stage === "down") setBenchPhase("down");
        if (done === "seated") setBench(toBench.seat);
        if (done) {
          benchMove.current = null;
          setBenchPhase(null);
        }
      }
    }
    if (go !== moving) setMoving(go);
    if (go && oneShot) setOneShot(null);
    if (!go && oneShot && faceTo.current) {
      // đứng diễn động tác: quay mặt mượt về ô đang thao tác
      const want = Math.atan2(
        faceTo.current[0] - pos.x,
        faceTo.current[1] - pos.z,
      );
      yaw.current +=
        Math.atan2(Math.sin(want - yaw.current), Math.cos(want - yaw.current)) *
        Math.min(1, dt * 10);
    }
    if (go && wantsRun !== running) setRunning(wantsRun);
    footstepMoving.current = go && canJump && !inAir && (pos.x !== px || pos.z !== pz);
    foot.updatePace(go && canJump, wantsRun, inAir ? null : pos, px, pz);
    // Vượt rào gửi điểm đáp riêng; nhảy khi đi/chạy vẫn đi qua kiểm tra đường đi thông thường.
    if (!sitting && !benchRef.current && (!inAir || jumpingForward)) sendPosition(controls?.azimuthAngle ?? 0, ridingRef.current);
    renderPosition.copy(pos);
    const vaultLift = inAir ? foot.pose(renderPosition) : 0;
    if (!ridingRef.current) correctionOffset.set(0, 0, 0);
    else if (correctionOffset.lengthSq() > 0) {
      renderPosition.add(correctionOffset);
      correctionOffset.multiplyScalar(Math.exp(-12 * dt));
      if (correctionOffset.lengthSq() < 0.000001) correctionOffset.set(0, 0, 0);
    }
    body.current?.position.copy(renderPosition);
    if (transition) body.current?.position.set(transition.bike.x, 0, transition.bike.z);
    // City slabs are raised above logical y=0. Only offset rendering, never the 2D network position.
    const surfaceHeight = city ? citySurfaceHeight(renderPosition.x, renderPosition.z) : 0;
    if (body.current && city) {
      const bodySurface = transition ? citySurfaceHeight(transition.bike.x, transition.bike.z) : surfaceHeight;
      body.current.position.y = bodySurface + (ridingRef.current || transition ? 0.008 : 0);
    }
    shadowGround.current = body.current?.position.y ?? surfaceHeight;
    if (body.current) body.current.position.y += vaultLift;
    playerPos.copy(pos);
    playerPos.moved = go && (pos.x !== px || pos.z !== pz);
    playerVehicle.code = mountedCode.current;
    playerVehicle.yaw = yaw.current;
    playerVehicle.speed = contactSpeed ?? rideV.current;
    if (suspension.current) {
      const step = Math.min(dt, 0.05);
      const accel = driving && step > 0 ? (rideV.current - oldSpeed) / step : 0;
      const lateral = driving && step > 0 ? rideV.current * vehicleYawDelta(oldYaw, yaw.current) / step : 0;
      leanState.current = bodyLean(accel, lateral, dt, leanState.current, drivingPreferences().reduceMotion || !!transition);
      suspension.current.rotation.set(leanState.current.pitch, 0, leanState.current.roll);
    } else {
      leanState.current = LEVEL_BODY;
    }
    // Xe hai bánh nghiêng vào cua
    lean.current += (wantLean.current - lean.current) * Math.min(1, dt * 6);
    if (body.current) body.current.rotation.set(0, transition?.bike.yaw ?? yaw.current, transition ? 0 : lean.current, "YXZ");
    tires?.(dt, rideV.current, braking, steer.current, leavesDriftMarks(drift.current.slip, rideV.current));
    if (avatarGroup.current) avatarGroup.current.visible = showAvatar;
    if (!controls || freeCamRef.current || photo || !ridingRef.current || transition || drivingGround)
      playerVehicle.shotStart = -Infinity;
    if (!controls || freeCamRef.current) return;
    const reset = cameraReset.current;
    const shake = cameraShake(playerVehicle, clock.elapsedTime);
    cameraReset.current = false;
    if (photo && camera instanceof THREE.PerspectiveCamera) {
      if (!restorePhoto.current) {
        restorePhoto.current = beginPhoto(camera);
        cameraCollision.reset();
      }
      firstPersonRef.current = false;
      cameraTarget.set(renderPosition.x, surfaceHeight + vaultLift + 0.95, renderPosition.z);
      framePhoto(camera, cameraTarget, yaw.current, photo, ridingRef.current && activeVehicle === "car");
    } else updatePlayerCamera({ controls, camera, pos: renderPosition, surfaceHeight, cameraSurfaceHeight, city, outdoor, riding: ridingRef.current, activeVehicle,
      course: drivingGround && activeVehicle !== "car",
      shake,
      carCode, riderSeat, carZoom: carZoom.current, windshield: windshield.current, look: gamepad?.rear ? { side: 0, rear: true } : driverLook.current,
      yaw: yaw.current, speed: rideV.current, cameraRideSpeed, moved: pos.x !== px || pos.z !== pz, held: held.current,
      rideView, viewBlend, firstPersonRef, syncCam, sinceDrag, forwardFor, fovDeg, walkView, reset, dt });
    let cutaway = false;
    if (outdoor && camera instanceof THREE.PerspectiveCamera) {
      if (!photo) {
        controls.getTarget(cameraTarget, false);
        cutaway = frameImpact(playerVehicle, camera, cameraTarget, renderPosition, surfaceHeight + shake,
          clock.elapsedTime, firstPersonRef.current);
        if (cutaway) firstPersonRef.current = false;
      }
      if (!photo && (reset || (!cutaway && viewBlend.current >= DRIVER_VIEW_READY))) cameraCollision.reset();
      if (photo || cutaway || viewBlend.current < DRIVER_VIEW_READY) {
        cameraOrigin.set(renderPosition.x, surfaceHeight + vaultLift + CAM.height, renderPosition.z);
        cameraCollision.clip(camera, cameraOrigin, cameraTarget, dt);
        if (!firstPersonRef.current) scene.userData.streetCanopyTarget = cameraOrigin;
        // Khi mái quá sát, giấu avatar để giữ camera ở dưới mái mà tóc không che góc nhìn.
        if (!ridingRef.current && !transition && body.current && avatarGroup.current &&
            isCameraTooCloseToAvatar(camera, body.current.position)) avatarGroup.current.visible = false;
      }
    }
    // Chỉ ẩn vỏ xe trong lúc camera đi xuyên qua cabin tới neo kính.
    const ready = !photo && !cutaway && !!driverWheel && ridingRef.current && viewBlend.current >= DRIVER_VIEW_READY;
    if (ready !== inCabin) setInCabin(ready);
    hideBody.current = firstPersonRef.current && closedCar && viewBlend.current < DRIVER_VIEW_READY;
    // Gọi mỗi khung cho gọn: engine tự bỏ qua khi giá trị chưa đổi và tự bắt kịp khi mới tạo lại sau khi đổi xe.
    engine.current?.setCabin(firstPersonRef.current);
  });

  function notifyBlockedExit() {
    bridge?.emit({ type: "notice", message: "Đỗ xe chỗ thoáng hơn" });
  }

  const finishAvatarClip = () => {
    if (rideTransition) {
      // Clip xong giữa hai frame: phát nốt tiếng cửa chưa qua mốc rồi chốt mốc để frame sau không phát lại
      if (carDoor)
        for (const sound of driverDoorSounds(rideTransition.mount, doorSoundTime.current, CAR_CLIP_DURATION, carDoor))
          playSound(sound);
      doorSoundTime.current = CAR_CLIP_DURATION;
      if (bicycle.finish(pos) === "blocked") notifyBlockedExit();
    } else if (foot.clip) {
      const { vault } = foot.action ?? {};
      const clear = (x: number, z: number) => {
        if (city || !vault) return ok(x, z);
        const plan = findFarmVault({ x: pos.x, y: pos.z }, { x: x - pos.x, y: z - pos.z }, rects, fences, houseLevel, unlockedPlots);
        return !!plan && Math.hypot(x - plan.landing.x, z - plan.landing.y) < 0.02;
      };
      if (foot.finish(pos, clear))
        sendPosition(controls?.azimuthAngle ?? 0, false, vault?.serverVault ? "land" : "client-land");
    } else setOneShot(null);
  };
  const playFootstep = () => {
    if (footstepMoving.current) {
      playSound(selectFootstepSound(mode, { x: pos.x, y: pos.z }), { volume: AUDIO_CONFIG.footstepGain });
    }
  };
  const bikeClip = activeVehicle === "motorbike" ? MOTORBIKE_CLIP : BICYCLE_CLIP;
  const act: AvatarClip = fishingView ? "idle" : npcRideRef.current ? (npcPassenger ? SIT_CLIP : "idle")
    : rideTransition
    ? carDoor
      ? (rideTransition.mount ? CAR_CLIP.ENTER : CAR_CLIP.EXIT)
      : (rideTransition.mount ? bikeClip.MOUNT : bikeClip.DISMOUNT)
    : riding || seat
    ? "driving"
    : theorySeat
    ? SIT_CLIP
    : benchPhase === "up"
    ? BENCH_CLIP.UP
    : bench
    ? BENCH_CLIP.REST
    : benchPhase === "down"
    ? BENCH_CLIP.DOWN
    : foot.clip ?? (moving
      ? running
        ? "run"
        : "walk"
      : (oneShot?.clip ?? "idle"));
  const seatPose = riding && !rideTransition ? riderSeat : null;
  // LocalDriver supplies both arms, including in open cars whose seated avatar is normally visible.
  const showAvatar = !driverActive && (seatPose?.visible ?? true);
  const vaultSupport = act === FOOT_CLIP.VAULT ? foot.action?.vault?.support : undefined;
  const raincoat = rain && !indoor && !rideTransition && !seat ? (riding ? activeVehicle : "walk") : undefined;
  return (
    <>
      <PlayerGround bridge={bridge} city={city} indoor={indoor} pos={pos} target={target} walkRoute={walkRoute} riding={ridingRef}
        canMove={(x, z) => !foot.action && !drivingGround && !npcRideRef.current && routeOk(x, z)} />
      {walkingPet && mode === "city" && (
        <PetHold bridge={walkingPet.id ? bridge : undefined} petId={walkingPet.id ?? ""}>
          <PetCompanion owner={body} ownerRunning={running || riding || npcPassenger} species={walkingPet.species} name={walkingPet.name} scale={walkingPet.scale} bestie={walkingPet.bestie} ownerName={walkingPet.ownerName} reaction={petReaction} accessory={walkingPet.accessory} />
        </PetHold>
      )}
      {bicycleMode && parkedBicycle && !rideTransition && !riding && <ParkedVehicle customization={vehiclePaint} upgrades={vehicleUpgrades} plate={vehiclePlate} bridge={bridge} code={activeCode} pose={parkedBicycle} />}
      <group ref={body} name="local-player">
        {riding && windshieldPosition && <object3D ref={windshield} position={windshieldPosition} name="windshield-camera" />}
        {/* Dựng xe trước người lái để useFrame xoay cổ lái/bàn đạp hoàn tất trước khi RiderRig giải IK */}
        {(ride.pending || riding || rideTransition) && (
          <group key={activeCode} visible={riding || !!rideTransition}>
            {driverActive && driverWheel && (
              <Suspense fallback={null}>
                <LocalDriver wheel={driverWheel} outfit={character?.outfit} steer={steer} />
              </Suspense>
            )}
            <LocalRide suspensionRef={carCode ? suspension : undefined} customization={vehiclePaint} upgrades={vehicleUpgrades} plate={vehiclePlate} bridge={bridge} showPassenger={outdoor && riding && !rideTransition} shipperOnDuty={outdoor && shipperDuty.active && !!(riding || rideTransition)} cargoBoxSkin={shipperDuty.cargoBoxSkin} careerTier={shipperDuty.careerTier} kind={activeCode} speedRef={rideV} throttleRef={throttle} steerRef={steer} doorRef={doorAngle} driverViewRef={riding && !rideTransition && !freeCam ? firstPersonRef : undefined} hideBodyRef={hideBody} night={night} rain={rain && !indoor} onReadyChange={ride.onReadyChange} onLoadError={ride.onLoadError} />
          </group>
        )}
        {/* ô tô mô hình kín mui thì ẩn người lái; xe mui trần (openSeat) hiện người ngồi đúng ghế lái */}
        <group
          ref={avatarGroup}
          visible={showAvatar}
        >
          <Suspense fallback={null}>
            <PresetAvatar
              benchHeight={benchHeight}
              outfit={character?.outfit}
              clip={act}
              transitionVehicle={rideTransition?.vehicle}
              nonce={oneShot?.n}
              timeScale={act === FOOT_CLIP.VAULT ? VAULT_PLAYBACK_RATE : city && moving && !riding && !rideTransition ? 0.9 : 1}
              progress={foot.action ? foot.progress : undefined}
              onFinished={finishAvatarClip}
              onFootstep={playFootstep}
              onReady={onAvatarReady}
              immediate={immediateAvatar}
              raincoat={raincoat === "car" ? undefined : raincoat}
              shipperOnDuty={outdoor && shipperDuty.active} shipperCareerTier={shipperDuty.careerTier}
            />
            {vaultSupport && <VaultHand support={vaultSupport} yaw={yaw.current} progress={foot.progress} />}
            <RiderRig
              hide={firstPersonRef}
              steer={steer}
              speed={rideV}
              // clip ô tô tự đặt tay lên vô lăng, không kéo IK về tay nắm cũ
              vehicle={riding || (rideTransition && !carDoor) ? activeCode : null}
              bicycleTransition={!!rideTransition}
              keepDoorWristClear={!!rideTransition && carDoor?.keepWristClear}
            />
          </Suspense>
        </group>
        {fishingView && <FishingRig yaw={yaw} view={fishingView} controls={controls} />}
        {city && <OverheadBubble chat={chatBubble} emote={emote} baseY={2.2} />}
      </group>
    </>
  );
}
