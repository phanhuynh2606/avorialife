// Người chơi điều khiển được trong vườn và ngoài phố: WASD/mũi tên (theo hướng camera) hoặc bấm xuống đất để tự đi tới;
// camera CameraControls bám theo (vẫn xoay/zoom được). Vườn: va chạm rào (chỉ ra ngõ qua cổng), nhà, ao, chuồng, gốc khế.
// Phố: va chạm theo OBSTACLES của world.ts (cùng nguồn server dùng), toạ độ bản đồ (x, y) = cảnh (x, z); gửi vị trí qua
// bridge "cityMove" để trang chơi đẩy lên realtime. shortcut: chưa chặn luống ruộng.
import type { WalkView } from "./bridge";
import { garageFoot } from "./garage-shed";
import { FARM_KENNEL_FOOT } from "./kennel";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BICYCLE_CLIP, CAR_CLIP, FOOT_CLIP, SIT_CLIP, type AvatarClip } from "./avatar/constants";
import { nearestBenchSeat, type BenchSeat } from "./hanoi/hanoi-benches";
import { PresetAvatar } from "./avatar/PresetAvatar";
import { VaultHand } from "./avatar/VaultHand";
import { usePlayerPos } from "./hooks/use-player-pos";
import { useBicycleTransition } from "./hooks/use-bicycle-transition";
import { useRideRequest } from "./hooks/use-ride-request";
import { useFootAnimation, VAULT_PLAYBACK_RATE } from "./hooks/use-foot-animation";
import { RIDE_PHASE, type CharacterLook, type RideState } from "@avoria/contracts";
import { NPC_RIDE_SEAT } from "./hanoi/NpcRideDrivers";
import type { GameBridge } from "./bridge";
import { PetCompanion, PetHold, type PetReaction } from "./PetCompanion";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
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
  DRIVING_GROUND,
  isDrivingInterior,
  drivingGroundWalkable,
  findCityRoute,
  findCityVault,
  sweepHanoiVehicle,
  vehicleYawDelta,
  HANOI_VEHICLE_FOOTPRINTS,
  PLAYER_COLLISION_RADIUS,
  CHARACTERS_CONFIG,
  type EmoteCode,
  type VehicleKind,
  type VehicleCode,
  VEHICLES,
} from "@avoria/game-config";
import { BicycleMesh, CAR_CLIP_STAND, VehicleMesh, vehicleWindshield, driverDoorAngle, driverSeatBlend, vehicleDriverDoor, vehicleRiderSeat } from "./vehicles";
import { useContactShadow } from "./ContactShadows";
export { BicycleMesh };
import {
  FARM,
  houseFootprint,
} from "./farm";
import { OverheadBubble } from "./speechBubble";
import { citySurfaceHeight } from "./city-surface";
import { BARNS, COOP, cityWalkable, findFarmVault, findPath, lineClear, solidFences, treeXZ, walkable } from "./player-walk";
import { RiderRig } from "./rider-rig";
import { LocalRide } from "./LocalRide";
import { useHallSeat } from "./interior/hall-seats";
import { CAM, DRIVER_VIEW_READY, RIDE_VIEW_COUNT, isCameraTooCloseToAvatar, updatePlayerCamera } from "./player-camera";
import { useCameraColliders } from "./hooks/use-camera-colliders";
import { farmPropFeet } from "./farm-props";
import { createEngine, playSfx, playSound, preloadSounds } from "./audio/sfx";
import { MOVEMENT_KEYS, usePlayerMovementKeys } from "./hooks/use-player-movement-keys";
import { markVehicleMovement, useCityPlayerSync } from "./hooks/use-city-player-sync";
import { driveInput, moveCityVehicle, moveDrivingGroundVehicle, VEHICLE_BLOCK } from "./hanoi/vehicle-motion";
import { playVehicleImpact } from "./hanoi/vehicle-impact-audio";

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
  character?: CharacterLook;
  onAvatarReady?: () => void;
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
          if (c.code === "sit" && cityRef.current && !ridingRef.current) {
            const near = nearestBenchSeat(body.current?.position.x ?? NaN, body.current?.position.z ?? NaN);
            if (near) setBench(near);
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
        } else if (c.type === "drivingTheorySeat" && interior === DRIVING_GROUND.code) {
          setBench(c.seat ?? null);
        } else if (c.type === "cycleRideView") {
          if (cityRef.current) rideView.current = (rideView.current + 1) % RIDE_VIEW_COUNT;
        }
      }),
    [bridge, interior, selfPlayerId],
  );
  // Ngồi bàn Cung Giải Trí: nhân vật vào ghế, khoá đi lại, rời bàn thì đứng lại chỗ cũ
  const seat = useHallSeat(indoor ? selfPlayerId : undefined);
  // Ghế đá ngoài phố (biểu cảm "Ngồi" khi đứng gần ghế); bấm đi/nhảy/bấm chỗ khác là đứng dậy
  const [bench, setBench] = useState<BenchSeat | null>(null);
  const benchRef = useRef(bench);
  benchRef.current = bench;
  useEffect(() => {
    if (!city) setBench(null);
  }, [city]);
  const seatRef = useRef(seat);
  seatRef.current = seat;
  const standAt = useRef<THREE.Vector3 | null>(null);
  const ride = useRideRequest(bridge, city, vehicle, autoRide);
  const { riding, setRiding } = ride;
  const ridingRef = useRef(false);
  ridingRef.current = riding;
  const cityRef = useRef(city);
  cityRef.current = city;
  // mã mẫu xe (giá/tốc độ/hình) và loại xe (chỗ ngồi, tay lái, cảm giác lái)
  const activeCode: VehicleCode = vehicle ?? "bicycle";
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
  useEffect(() => {
    preloadSounds(["step_dirt", "step_road", "step_wood", "veh_start", "veh_brake"]);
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
  // Lệnh đi-tới-rồi-làm đang chạy: goal là điểm đứng cạnh ô/cây, face là chỗ quay mặt khi tới
  const walk = useRef<{
    id: number;
    goal: THREE.Vector3;
    face: [number, number];
    clip: AvatarClip;
    route: THREE.Vector3[];
    cur: THREE.Vector3 | null;
  } | null>(null);
  // target hiện tại là điểm đang đi tới của lệnh đi-tới-rồi-làm (bấm phím/bấm chỗ khác sẽ thay target → không còn)
  const onRoute = (w: { cur: THREE.Vector3 | null }) =>
    !!target.current && target.current === w.cur;
  const arrived = useRef(false); // chỉ true khi chạm đích thật (không phải bị phím/bấm chỗ khác thay target)
  const stuckFor = useRef(0); // giây đi mà không nhích: kẹt rào/vật cản thì huỷ
  const finishWalk = (ok: boolean) => {
    const w = walk.current;
    if (!w) return;
    walk.current = null;
    bridge?.emit({ type: "walkDone", id: w.id, ok });
    if (!ok) return;
    faceTo.current = w.face;
    setOneShot((o) => ({ clip: w.clip, n: (o?.n ?? 0) + 1 }));
  };
  useEffect(
    () =>
      bridge?.onCommand((c) => {
        if (c.type !== "walkTo") return;
        const p = c.tree
          ? treeXZ(c.tree)
          : c.plotIndex != null
            ? FARM.plots[c.plotIndex]
            : undefined;
        if (!p)
          return void bridge.emit({ type: "walkDone", id: c.id, ok: true });
        if (walk.current) finishWalk(false); // lệnh mới thay lệnh cũ
        target.current = null; // dừng bước cũ trước khi tính đường mới
        const ok = okRef.current; // va chạm theo cấp nhà hiện tại (listener chỉ đăng ký 1 lần)
        // ô đất: bước hẳn lên ô (cách tâm 0,25 m, vẫn trong ô 1 × 1 m); cây khế đứng ngoài tán 1,4 m
        const reach = c.tree ? 1.4 : 0.25;
        const d = Math.hypot(pos.x - p[0], pos.z - p[1]) || 1;
        // điểm đứng: phía người chơi trước, rồi 12 hướng quanh ô/cây gần người chơi nhất; lấy cái đầu tiên có đường tới
        const front = new THREE.Vector3(
          p[0] + ((pos.x - p[0]) / d) * reach,
          0,
          p[1] + ((pos.z - p[1]) / d) * reach,
        );
        const cands = [
          front,
          ...Array.from(
            { length: 12 },
            (_, k) =>
              new THREE.Vector3(
                p[0] + Math.cos((k * Math.PI) / 6) * reach,
                0,
                p[1] + Math.sin((k * Math.PI) / 6) * reach,
              ),
          ).sort((a, b) => a.distanceTo(pos) - b.distanceTo(pos)),
        ].filter((v) => ok(v.x, v.z));
        // đứng sẵn cạnh ô mà nhìn thẳng tới được (không cách rào) thì làm luôn
        const near =
          d <= reach + (c.tree ? 0.5 : 0.15) &&
          lineClear(pos, new THREE.Vector3(p[0], 0, p[1]), ok, reach * 0.6);
        let goal = front,
          route: THREE.Vector3[] | null = null;
        if (!near)
          for (const v of cands)
            if ((route = findPath(pos, v, ok))) {
              goal = v;
              break;
            }
        walk.current = {
          id: c.id,
          goal,
          face: [p[0], p[1]],
          clip: c.clip,
          route: route ?? [],
          cur: null,
        };
        if (!near && !route) return void finishWalk(false); // không có đường tới
        if (near) {
          target.current = null; // đứng sẵn cạnh: dừng bước cũ rồi làm luôn
          finishWalk(true);
        } else {
          arrived.current = false;
          stuckFor.current = 0;
          walk.current.cur = walk.current.route.shift() ?? goal;
          target.current = walk.current.cur;
        }
      }),
    [bridge],
  );
  useEffect(
    () =>
      bridge?.onCommand((c) => {
        if (c.type !== "playClip") return;
        const p = c.plotIndex != null ? FARM.plots[c.plotIndex] : undefined;
        faceTo.current = c.tree
          ? [...treeXZ(c.tree)]
          : p
            ? [p[0], p[1]]
            : null;
        setOneShot((o) => ({ clip: c.clip, n: (o?.n ?? 0) + 1 }));
      }),
    [bridge],
  );
  const controls = useThree(
    (s) => s.controls,
  ) as unknown as CameraControlsImpl | null;
  useEffect(() => {
    if (!bridge || !walkView || riding || freeCam) return;
    const onKey = (event: KeyboardEvent) => {
      const focus = document.activeElement;
      if (event.code !== "KeyV" || event.repeat ||
        (focus instanceof HTMLElement && (focus.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(focus.tagName))) ||
        document.querySelector('[aria-modal="true"]')) return;
      bridge.emit({ type: "walkViewChanged", walkView: walkView === "close" ? "standard" : "close" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bridge, walkView, riding, freeCam]);
  useEffect(() => {
    if (controls && walkView && !riding && !freeCam) {
      void controls.dollyTo(walkView === "close" ? CAM.closeDistance : CAM.distance, true);
    }
  }, [controls, walkView, riding, freeCam]);
  // Khi lái xe ngoài phố: khóa xoay camera bằng chuột/chạm để chase-cam bám cố định sau đuôi xe, xuống xe thì mở lại.
  const freeCamRef = useRef(freeCam);
  freeCamRef.current = freeCam;
  useEffect(() => {
    if (!controls || !city || !riding || freeCam) return;
    const prevLeft = controls.mouseButtons.left;
    const prevRight = controls.mouseButtons.right;
    const prevTouch = controls.touches.one;
    const prevMin = controls.minDistance;
    const prevMaxPolar = controls.maxPolarAngle;
    controls.mouseButtons.left = CameraControlsImpl.ACTION.NONE;
    controls.mouseButtons.right = CameraControlsImpl.ACTION.NONE;
    controls.touches.one = CameraControlsImpl.ACTION.NONE;
    // góc lái (nhìn từ đầu người lái) cần camera sát hơn giới hạn thường
    controls.minDistance = 0.05;
    // góc thứ nhất nhìn gần ngang mặt đường
    controls.maxPolarAngle = Math.PI / 2;
    // V: đổi góc nhìn khi đang lái
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (e.code !== "KeyV" || e.repeat || (el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable))) return;
      rideView.current = (rideView.current + 1) % RIDE_VIEW_COUNT;
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      controls.mouseButtons.left = prevLeft;
      controls.mouseButtons.right = prevRight;
      controls.touches.one = prevTouch;
      controls.minDistance = prevMin;
      controls.maxPolarAngle = prevMaxPolar;
    };
  }, [controls, city, riding, freeCam]);
  const body = useRef<THREE.Group>(null);
  const shadowGround = useRef(0);
  useContactShadow(body, riding ? activeVehicle : undefined, shadowGround);
  const playerPos = usePlayerPos();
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
  }, [playerPos, pos]);
  const target = useRef<THREE.Vector3 | null>(null);
  const walkRoute = useRef<THREE.Vector3[]>([]); // các điểm rẽ còn lại khi bấm đất ngoài phố
  const held = useRef(new Set<string>());
  // cần lái cảm ứng từ HUD (mobile); null = không chạm
  const pad = useRef<{ throttle: number; turn: number } | null>(null);
  useEffect(() => bridge?.onCommand((c) => {
    if (c.type === "drivePad") pad.current = c.throttle || c.turn ? { throttle: c.throttle, turn: c.turn } : null;
  }), [bridge]);
  const [moving, setMoving] = useState(false);
  const run = useRef(false); // đang giữ Shift
  const [running, setRunning] = useState(false);
  const lastRunDirection = useMemo(() => new THREE.Vector3(), []);
  // Lái xe: vận tốc có dấu (m/s, âm = lùi) và độ nghiêng thân xe (rad)
  const rideV = useRef(0);
  const rideView = useRef(0);
  const viewBlend = useRef(0);
  const firstPersonRef = useRef(false);
  const hideBody = useRef(false);
  const windshield = useRef<THREE.Object3D>(null);
  const windshieldPosition = vehicleWindshield(activeCode);
  const closedCar = activeVehicle === "car" && !vehicleRiderSeat(activeCode).visible;
  // tay lái: tiến dần tới hướng bấm A/D thay vì bẻ ngoặt ngay
  const steer = useRef(0);
  const lean = useRef(0);
  const wantLean = useRef(0);
  const yaw = useRef(spawnYaw); // mặc định quay mặt về phía nhà (-z) lúc vào
  const mountedCode = useRef<VehicleCode | null>(null);
  const { sendPosition, syncCam, correctionOffset } = useCityPlayerSync(bridge, city, pos, yaw, rideV, target, setRiding, drivingGround && autoRide);
  const npcRideRef = useRef<RideState | null>(null);
  const [npcPassenger, setNpcPassenger] = useState(false);
  useEffect(() => bridge?.onCommand((command) => {
    if (command.type !== "npcRide" || !outdoor) return;
    const ride = command.ride;
    const passenger = ride?.phase === RIDE_PHASE.RIDING;
    const active = passenger || ride?.phase === RIDE_PHASE.PICKUP;
    const previous = npcRideRef.current;
    npcRideRef.current = active ? ride : null;
    if (previous?.phase === ride?.phase && active) return;
    setNpcPassenger(passenger);
    setMoving(false);
    target.current = null;
    standAt.current = null;
    walkRoute.current = [];
    if (benchRef.current) {
      benchRef.current = null;
      setBench(null);
    }
    if (ride?.pose) {
      pos.set(ride.pose.x, 0, ride.pose.y);
      yaw.current = ride.pose.yaw;
      syncCam.current = true;
    }
    if (passenger) rideView.current = 0;
  }), [bridge, outdoor, pos, syncCam]);
  const renderPosition = useMemo(() => new THREE.Vector3(), []);
  const cameraSurfaceHeight = useRef(0);
  const cameraRideSpeed = useRef(0);
  const cameraReset = useRef(false);
  const cameraOrigin = useMemo(() => new THREE.Vector3(), []);
  const cameraTarget = useMemo(() => new THREE.Vector3(), []);
  const sinceDrag = useRef(Infinity); // giây kể từ lần người chơi kéo xoay camera
  const forwardFor = useRef(0); // giây đã giữ riêng W
  // cây táo/cam chỉ chặn đường khi đã trồng (chưa mua thì chỗ đó là cỏ trống)
  const [orchard, setOrchard] = useState("");
  useEffect(() => bridge?.onCommand((c) => {
    if (c.type === "setFarm") setOrchard(c.trees.filter((t) => t.owned && t.code in FARM.orchard).map((t) => t.code).join());
  }), [bridge]);
  // vật cản theo cấp nhà hiện tại (nhà to thêm khi nâng cấp)
  const rects = useMemo(
    () => [
      ...houseFootprint(houseLevel), ...farmPropFeet(houseLevel), COOP, ...BARNS, garageFoot(hasCar), ...(kennel ? [FARM_KENNEL_FOOT] : []),
      ...(orchard ? orchard.split(",") : []).map((code) => {
        const [x, , z] = FARM.orchard[code]!;
        return [x - 0.4, z - 0.4, x + 0.4, z + 0.4] as [number, number, number, number];
      }),
    ],
    [houseLevel, kennel, hasCar, orchard],
  );
  const fences = useMemo(() => solidFences(houseLevel), [houseLevel]);
  const terrainOk = indoor
    ? (x: number, z: number) => drivingGround && ridingRef.current
      ? drivingGroundWalkable({ x, y: z }, activeCode, interior ?? undefined)
      : interiorWalkable(interior ?? "", { x, y: z }, 0.3, interiorRoom)
    : city
    ? cityWalkable
    : (x: number, z: number) => walkable(x, z, rects, fences);
  // Ô tô đỗ lại sau khi xuống xe là vật cản; xe 2 bánh nhỏ vẫn đi xuyên như cũ
  const parkedCar = activeVehicle === "car" && !riding && !rideTransition ? parkedBicycle : null;
  const ok = parkedCar
    ? (x: number, z: number) => {
        const [half, rear, front] = HANOI_VEHICLE_FOOTPRINTS[activeCode]!;
        const dx = x - parkedCar.x, dz = z - parkedCar.z;
        const sin = Math.sin(parkedCar.yaw), cos = Math.cos(parkedCar.yaw);
        const along = dx * sin + dz * cos, side = dx * cos - dz * sin;
        const r = PLAYER_COLLISION_RADIUS;
        const inside = Math.abs(side) < half + r && along > -rear - r && along < front + r;
        return !inside && terrainOk(x, z);
      }
    : terrainOk;
  const okRef = useRef(ok);
  okRef.current = ok;
  // Camera góc nhìn thứ ba (chế độ mặc định): đứng sau lưng, cao hơn đầu, nhìn chếch xuống. Tắt kéo dời (pan) để
  // camera luôn lấy nhân vật làm tâm; kéo chuột trái vẫn xoay quanh, lăn chuột vẫn zoom.
  useEffect(() => {
    if (!controls) return;
    controls.mouseButtons.right = CameraControlsImpl.ACTION.NONE;
    controls.touches.two = CameraControlsImpl.ACTION.TOUCH_DOLLY;
    controls.touches.three = CameraControlsImpl.ACTION.NONE;
    cameraSurfaceHeight.current = city ? citySurfaceHeight(pos.x, pos.z) : 0;
    controls.moveTo(
      pos.x,
      CAM.height + cameraSurfaceHeight.current,
      pos.z,
      false,
    );
    controls.rotateTo(yaw.current + Math.PI, CAM.polar, false);
    controls.dollyTo(CAM.distance, false);
  }, [controls, pos]);
  const cameraCollision = useCameraColliders(controls, houseLevel, outdoor, freeCam || (!outdoor && riding));
  useEffect(() => {
    if (!outdoor || freeCam) return;
    const off = bridge?.onCommand((command) => {
      if (command.type === "resetCamera") cameraReset.current = true;
    });
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "KeyR" || event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const focus = document.activeElement;
      if (focus instanceof HTMLElement && (focus.isContentEditable || focus.matches("input, textarea, select"))) return;
      cameraReset.current = true;
    };
    window.addEventListener("keydown", onKey);
    return () => {
      off?.();
      window.removeEventListener("keydown", onKey);
      cameraReset.current = false;
    };
  }, [bridge, outdoor, freeCam]);

  usePlayerMovementKeys(held, run, target, walkRoute, foot.requested);

  useFrame(({ camera }, dt) => {
    const npcRide = outdoor ? npcRideRef.current : null;
    if (npcRide) {
      held.current.clear();
      pad.current = null;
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
      if (avatarGroup.current) avatarGroup.current.visible = true;
      if (controls && !freeCamRef.current) updatePlayerCamera({
        controls, camera, pos, surfaceHeight, cameraSurfaceHeight, city, outdoor,
        riding: npcPassenger, activeVehicle: "motorbike", windshield: null, yaw: yaw.current, speed: 0, cameraRideSpeed,
        moved: !!npcRide.pose, held: held.current, rideView, viewBlend, firstPersonRef,
        syncCam, sinceDrag, forwardFor, fovDeg, walkView, dt,
      });
      return;
    }
    const px = pos.x,
      pz = pos.z;
    if (benchRef.current && (held.current.size || target.current || foot.requested.current || pad.current || ridingRef.current)) {
      benchRef.current = null;
      setBench(null);
      foot.requested.current = false;
    }
    const sitting = seatRef.current ?? benchRef.current;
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
    const oldYaw = yaw.current;
    const mount = foot.action ? null : ride.takeReadyRequest();
    if (mount?.instant) setRiding(true);
    else if (mount) bicycle.toggle(ridingRef.current, true);
    const { transition, brakeKeys, started, blocked } = bicycle.advance(pos, oldYaw, ridingRef.current, rideV.current);
    if (blocked) bridge?.emit({ type: "notice", message: "Hai bên xe bị chắn, hãy đỗ chỗ thoáng hơn" });
    if (started && transition) bridge?.emit({ type: "vehicleTransition", transition: { vehicle: transition.vehicle, mount: transition.mount, side: transition.side, pose: { x: transition.bike.x, y: transition.bike.z, yaw: vehicleYawDelta(0, transition.bike.yaw) } } });
    if (started) setOneShot(null);
    doorTime.current = started ? 0 : doorTime.current + dt;
    const exitSide = transition?.side ?? 1;
    doorAngle.current = transition && carDoor && exitSide === 1 ? driverDoorAngle(transition.mount, doorTime.current, carDoor) : 0;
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
      } else {
        const seat = ridingRef.current ? riderSeat : null;
        avatarGroup.current.position.set(seat?.x ?? 0, seat?.y ?? 0, seat?.z ?? 0);
      }
    }
    const canJump = !ridingRef.current && !transition && !sitting;
    let airAction = canJump ? foot.action : null;
    if (foot.action && !canJump) foot.finish(pos, () => false);
    if (foot.requested.current && canJump && !airAction && !oneShot) {
      const from = { x: pos.x, y: pos.z };
      const forward = { x: Math.sin(oldYaw), y: Math.cos(oldYaw) };
      const vault = indoor ? null : city
        ? findCityVault(from, forward)
        : findFarmVault(from, forward, rects, fences);
      airAction = foot.start(pos, vault, lastRunDirection);
      if (vault) sendPosition(controls?.azimuthAngle ?? 0, false, "start");
    }
    const inAir = !!airAction;
    const jumpingFromRun = airAction?.runDirection;
    const wantsRun = !!jumpingFromRun || run.current;
    foot.requested.current = false;
    if (!ridingRef.current || !city || indoor) mountedCode.current = null;
    else if (mountedCode.current !== activeCode) {
      const pose = { x: pos.x, y: pos.z, yaw: oldYaw };
      if (sweepHanoiVehicle(pose, pose, activeCode).hit) {
        ridingRef.current = false;
        setRiding(false);
      } else {
        mountedCode.current = activeCode;
        if (VEHICLES[activeCode]?.energy === "petrol") playSound("veh_start");
      }
    }
    const onRaised = outdoor && ridingRef.current && citySurfaceHeight(pos.x, pos.z) > RIDE_HANDLING.raisedAbove;
    const citySpeed = ridingRef.current
      ? Math.min(
          vehicleSpeed(activeCode, fuelM),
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
    const driving =
      !transition && !inAir && city && ridingRef.current && (held.current.size > 0 || !!pad.current || Math.abs(rideV.current) > 0.05);
    if (transition || inAir) {
      rideV.current = 0;
      steer.current = 0;
      wantLean.current = 0;
      target.current = null;
      if (jumpingFromRun) dir.copy(jumpingFromRun);
    } else if (driving) {
      const keys = brakeKeys ?? held.current;
      const input = driveInput(keys, rideV.current, steer.current, oldYaw, citySpeed, activeVehicle === "car", dt, brakeKeys ? undefined : (pad.current ?? undefined));
      if (input.brakeDeceleration > 0) {
        const now = performance.now();
        if (shouldPlayVehicleBrake(rideV.current, input.brakeDeceleration, now - lastBrakeSound.current)) {
          lastBrakeSound.current = now;
          playSound("veh_brake");
        }
      }
      rideV.current = input.velocity;
      engine.current?.setSpeed(input.velocity, citySpeed);
      yaw.current = input.yaw;
      steer.current = input.steering;
      wantLean.current = input.lean;
      if (input.distance > 0) {
        dir.set(Math.sin(input.yaw) * Math.sign(input.velocity), 0, Math.cos(input.yaw) * Math.sign(input.velocity));
        stepNow = input.distance;
      }
    } else {
      if (!ridingRef.current) rideV.current = 0;
      steer.current = 0;
      wantLean.current = 0;
      for (const k of held.current) {
        const [x, z] = MOVEMENT_KEYS[k]!;
        dir.x += x;
        dir.z += z;
      }
      // joystick đi bộ: cùng chiều phím (tiến = −z, trái = −x)
      if (pad.current && !sitting) {
        dir.x -= pad.current.turn;
        dir.z -= pad.current.throttle;
        target.current = null;
      }
      if (dir.lengthSq() > 0)
        dir.normalize().applyAxisAngle(UP_AXIS, controls?.azimuthAngle ?? 0);
    }
    if (dir.lengthSq() === 0 && target.current) {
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
    if (go && mountedCode.current) {
      const from = { x: pos.x, y: pos.z, yaw: oldYaw };
      const turn = vehicleYawDelta(oldYaw, Math.atan2(dir.x, dir.z));
      const maxTurn = Math.min(dt, 0.05) * RIDE_HANDLING.turnRate[activeVehicle === "car" ? "car" : "twoWheels"];
      const want = driving ? yaw.current : oldYaw + Math.max(-maxTurn, Math.min(maxTurn, turn));
      const curb = driving && !onRaised && Math.abs(rideV.current) > RIDE_HANDLING.curbClimbSpeed;
      const to = { x: pos.x + dir.x * stepNow, y: pos.z + dir.z * stepNow, yaw: want };
      const motion = drivingGround
        ? moveDrivingGroundVehicle(from, to, mountedCode.current, interior ?? undefined)
        : moveCityVehicle(from, to, mountedCode.current, curb);
      pos.set(motion.pose.x, 0, motion.pose.y);
      yaw.current = motion.pose.yaw;
      const speedBefore = Math.abs(rideV.current);
      rideV.current *= motion.speedScale;
      if (motion.blockedBy && speedBefore - Math.abs(rideV.current) >= 1) {
        if (motion.blockedBy === VEHICLE_BLOCK.OBSTACLE) playVehicleImpact();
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
        else {
          target.current = null;
          // đâm vào tường: xe khựng lại
          rideV.current = 0;
          break;
        }
      }
      // Đi bộ hoặc đi tự động theo điểm bấm thì quay mặt theo hướng di chuyển; lái xe phím đã tự xoay bằng A/D
      if (!driving) {
        const want = Math.atan2(dir.x, dir.z);
        yaw.current +=
          Math.atan2(Math.sin(want - yaw.current), Math.cos(want - yaw.current)) *
          Math.min(1, dt * 10);
      }
    }
    // kẹt (đi ~0,6 giây không nhích được bao nhiêu) thì bỏ target → huỷ bên dưới
    if (walk.current && onRoute(walk.current)) {
      stuckFor.current =
        Math.hypot(pos.x - px, pos.z - pz) < step * 0.2
          ? stuckFor.current + dt
          : 0;
      if (stuckFor.current > 0.6) target.current = null;
    }
    // target bị bỏ: chạm đích thật thì làm, còn bấm phím/bấm chỗ khác/kẹt thì huỷ
    if (walk.current && !onRoute(walk.current)) finishWalk(arrived.current);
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
    if (!inAir) {
      if (canJump && wantsRun) lastRunDirection.set(pos.x - px, 0, pos.z - pz);
      else lastRunDirection.set(0, 0, 0);
    }
    if (go && wantsRun !== running) setRunning(wantsRun);
    footstepMoving.current = go && canJump && !inAir && (pos.x !== px || pos.z !== pz);
    foot.updatePace(go && canJump, wantsRun);
    // Vượt rào gửi điểm đáp riêng; nhảy khi chạy vẫn đi qua kiểm tra đường đi thông thường.
    if (!sitting && (!inAir || jumpingFromRun)) sendPosition(controls?.azimuthAngle ?? 0, ridingRef.current);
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
    // Xe hai bánh nghiêng vào cua
    lean.current += (wantLean.current - lean.current) * Math.min(1, dt * 6);
    if (body.current) body.current.rotation.set(0, transition?.bike.yaw ?? yaw.current, transition ? 0 : lean.current, "YXZ");
    if (avatarGroup.current) avatarGroup.current.visible = seatPose?.visible ?? true;
    if (!controls || freeCamRef.current) return;
    const reset = cameraReset.current;
    cameraReset.current = false;
    updatePlayerCamera({ controls, camera, pos: renderPosition, surfaceHeight, cameraSurfaceHeight, city, outdoor, riding: ridingRef.current, activeVehicle,
      windshield: windshield.current,
      yaw: yaw.current, speed: rideV.current, cameraRideSpeed, moved: pos.x !== px || pos.z !== pz, held: held.current,
      rideView, viewBlend, firstPersonRef, syncCam, sinceDrag, forwardFor, fovDeg, walkView, reset, dt });
    if (outdoor && camera instanceof THREE.PerspectiveCamera) {
      if (reset || viewBlend.current >= DRIVER_VIEW_READY) cameraCollision.reset();
      if (viewBlend.current < DRIVER_VIEW_READY) {
        cameraOrigin.set(renderPosition.x, surfaceHeight + vaultLift + CAM.height, renderPosition.z);
        controls.getTarget(cameraTarget, false);
        cameraCollision.clip(camera, cameraOrigin, cameraTarget, dt);
        // Khi mái quá sát, giấu avatar để giữ camera ở dưới mái mà tóc không che góc nhìn.
        if (!ridingRef.current && !transition && body.current && avatarGroup.current &&
            isCameraTooCloseToAvatar(camera, body.current.position)) avatarGroup.current.visible = false;
      }
    }
    // Chỉ ẩn vỏ xe trong lúc camera đi xuyên qua cabin tới neo kính.
    hideBody.current = firstPersonRef.current && closedCar && viewBlend.current < DRIVER_VIEW_READY;
  });

  // Bấm xuống đất (không kéo xoay camera) thì đi tới chỗ bấm
  const onGround = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6 || foot.action || drivingGround || npcRideRef.current) return;
    if (!ok(e.point.x, e.point.z)) return;
    const to = e.point.clone().setY(0);
    // phố có khối nhà chắn giữa: tìm đường vòng (vườn rộng thoáng nên đi thẳng như cũ)
    const route = city
      ? findCityRoute({ x: pos.x, y: pos.z }, { x: to.x, y: to.z }, ridingRef.current).map(
          (p) => new THREE.Vector3(p.x, 0, p.y),
        )
      : null;
    if (city && !route?.length) return;
    if (route && route.length > 1) {
      walkRoute.current = route;
      target.current = route.shift()!;
    } else {
      walkRoute.current = [];
      target.current = to;
    }
  };

  const finishAvatarClip = () => {
    if (rideTransition) bicycle.finish(pos);
    else if (foot.clip) {
      const { vault } = foot.action ?? {};
      const clear = (x: number, z: number) => {
        if (city || !vault) return ok(x, z);
        const plan = findFarmVault({ x: pos.x, y: pos.z }, { x: x - pos.x, y: z - pos.z }, rects, fences);
        return !!plan && Math.hypot(x - plan.landing.x, z - plan.landing.y) < 0.02;
      };
      if (foot.finish(pos, clear)) sendPosition(controls?.azimuthAngle ?? 0, false, "land");
    } else setOneShot(null);
  };
  const playFootstep = () => {
    if (footstepMoving.current) {
      playSound(selectFootstepSound(mode, { x: pos.x, y: pos.z }), { volume: AUDIO_CONFIG.footstepGain });
    }
  };
  const act: AvatarClip = npcRideRef.current ? (npcPassenger ? SIT_CLIP : "idle")
    : rideTransition
    ? carDoor
      ? (rideTransition.mount ? CAR_CLIP.ENTER : CAR_CLIP.EXIT)
      : (rideTransition.mount ? BICYCLE_CLIP.MOUNT : BICYCLE_CLIP.DISMOUNT)
    : riding || seat
    ? "driving"
    : bench
    ? SIT_CLIP
    : foot.clip ?? (moving
      ? running
        ? "run"
        : "walk"
      : (oneShot?.clip ?? "idle"));
  const seatPose = riding && !rideTransition ? riderSeat : null;
  const vaultSupport = act === FOOT_CLIP.VAULT ? foot.action?.vault?.support : undefined;
  const raincoat = rain && !indoor && !rideTransition && !seat ? (riding ? activeVehicle : "walk") : undefined;
  return (
    <>
      <mesh
        rotation-x={-Math.PI / 2}
        position={
          city
            ? [WORLD_CONFIG.origin.x + WORLD_CONFIG.width / 2, 0.001, WORLD_CONFIG.origin.y + WORLD_CONFIG.height / 2]
            : [0, 0.001, 0]
        }
        onClick={onGround}
        visible={false}
      >
        <planeGeometry
          args={city ? [WORLD_CONFIG.width, WORLD_CONFIG.height] : [160, 160]}
        />
      </mesh>
      {walkingPet && mode === "city" && (
        <PetHold bridge={walkingPet.id ? bridge : undefined} petId={walkingPet.id ?? ""}>
          <PetCompanion owner={body} ownerRunning={running || riding || npcPassenger} species={walkingPet.species} name={walkingPet.name} scale={walkingPet.scale} bestie={walkingPet.bestie} ownerName={walkingPet.ownerName} reaction={petReaction} accessory={walkingPet.accessory} />
        </PetHold>
      )}
      {bicycleMode && parkedBicycle && !rideTransition && !riding && (
        <group
          name="parked-bicycle"
          position={[parkedBicycle.x, citySurfaceHeight(parkedBicycle.x, parkedBicycle.z) + 0.008, parkedBicycle.z]}
          rotation-y={parkedBicycle.yaw}
        >
          <VehicleMesh kind={activeCode} />
        </group>
      )}
      <group ref={body} name="local-player">
        {riding && windshieldPosition && <object3D ref={windshield} position={windshieldPosition} name="windshield-camera" />}
        {/* Dựng xe trước người lái để useFrame xoay cổ lái/bàn đạp hoàn tất trước khi RiderRig giải IK */}
        {(ride.pending || riding || rideTransition) && (
          <group key={activeCode} visible={riding || !!rideTransition}>
            <LocalRide bridge={bridge} showPassenger={outdoor && riding && !rideTransition} shipperOnDuty={outdoor && shipperDuty.active && !!(riding || rideTransition)} cargoBoxSkin={shipperDuty.cargoBoxSkin} careerTier={shipperDuty.careerTier} kind={activeCode} speedRef={rideV} steerRef={steer} doorRef={doorAngle} hideBodyRef={hideBody} night={night} rain={rain && !indoor} onReadyChange={ride.onReadyChange} onLoadError={ride.onLoadError} />
          </group>
        )}
        {/* ô tô mô hình kín mui thì ẩn người lái; xe mui trần (openSeat) hiện người ngồi đúng ghế lái */}
        <group
          ref={avatarGroup}
          visible={seatPose ? seatPose.visible : true}
        >
          <Suspense fallback={null}>
            <PresetAvatar
              preset={character?.preset}
              colors={character?.colors ?? CHARACTERS_CONFIG.presets[CHARACTERS_CONFIG.defaultPreset]!.defaultColors}
              clip={act}
              nonce={oneShot?.n}
              timeScale={act === FOOT_CLIP.VAULT ? VAULT_PLAYBACK_RATE : city && moving && !riding && !rideTransition ? 0.9 : 1}
              progress={foot.action ? foot.progress : undefined}
              onFinished={finishAvatarClip}
              onFootstep={playFootstep}
              onReady={onAvatarReady}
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
        {city && <OverheadBubble chat={chatBubble} emote={emote} baseY={2.2} />}
      </group>
    </>
  );
}
