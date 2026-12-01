// Người chơi điều khiển được trong vườn và ngoài phố: WASD/mũi tên (theo hướng camera) hoặc bấm xuống đất để tự đi tới;
// camera CameraControls bám theo (vẫn xoay/zoom được). Vườn: va chạm rào (chỉ ra ngõ qua cổng), nhà, ao, chuồng, gốc khế.
// Phố: va chạm theo OBSTACLES của world.ts (cùng nguồn server dùng), toạ độ bản đồ (x, y) = cảnh (x, z); gửi vị trí qua
// bridge "cityMove" để trang chơi đẩy lên realtime. shortcut: chưa chặn luống ruộng.
import { garageFoot } from "./garage-shed";
import { FARM_KENNEL_FOOT } from "./kennel";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type AvatarClip } from "./avatar/constants";
import { PresetAvatar } from "./avatar/PresetAvatar";
import { usePlayerPos } from "./hooks/use-player-pos";
import type { CharacterLook } from "@avoria/contracts";
import type { GameBridge } from "./bridge";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import CameraControlsImpl from "camera-controls";
import * as THREE from "three/webgpu";
import {
  WORLD_CONFIG,
  pushingInWalkingStreet,
  RIDE_HANDLING,
  vehicleSpeed,
  interiorWalkable,
  findCityRoute,
  sweepHanoiVehicle,
  vehicleYawDelta,
  CHARACTERS_CONFIG,
  type EmoteCode,
  type VehicleKind,
  type VehicleCode,
  VEHICLES,
} from "@avoria/game-config";
import { BicycleMesh, VEHICLE_RIDER, VehicleMesh, vehicleRiderSeat } from "./vehicles";
export { BicycleMesh };
import {
  FARM,
  houseFootprint,
} from "./farm";
import { OverheadBubble } from "./speechBubble";
import { citySurfaceHeight } from "./city-surface";
import { BARNS, COOP, cityWalkable, findPath, lineClear, solidFences, treeXZ, walkable } from "./player-walk";
import { RiderRig } from "./rider-rig";
import { useHallSeat } from "./interior/hall-seats";
import { useCameraColliders } from "./hooks/use-camera-colliders";
import { MOVEMENT_KEYS, usePlayerMovementKeys } from "./hooks/use-player-movement-keys";
import { useCityPlayerSync } from "./hooks/use-city-player-sync";
import { driveInput, moveCityVehicle } from "./hanoi/vehicle-motion";

// Phố: đi chậm hơn trần server 10% để gói đến dồn (mạng giật) vẫn không vượt quãng cho phép → không bị kéo ngược
const CITY_SPEED = WORLD_CONFIG.walkSpeed * 0.9;

// Camera sau lưng: tâm ngang vai, cách 5,5 m, nhìn chếch xuống ~13° (gần ngang tầm mắt, thấy đường phía trước);
// mái nhà/cổng (userData.camBlock) chắn giữa thì camera tự kéo lại gần thay vì chui vào trong mái.
// recenter: tốc độ tự xoay về sau lưng (1/giây, chậm cho êm); idle: chờ bao lâu sau khi người chơi kéo xoay (giây)
const CAM_H = 1.6;
/**
 * Góc nhìn khi lái (phím V): 0 = thứ ba (sau lưng), 1 = thứ nhất (mắt người lái).
 * Thứ nhất: nhìn vào điểm cách mắt `dist` m phía trước nên camera nằm đúng ở mắt (đầu đã ẩn nên đặt mắt ngay chỗ đầu);
 * FOV rộng + chúc ~17° để thấy tay lái và hai tay ở mép dưới màn hình.
 */
const RIDE_VIEWS = [
  { first: false, fov: 40, dist: 6.5, carDist: 2, polar: 1.33, height: CAM_H, carHeight: CAM_H, ahead: 2, eyeZ: 0 },
  { first: true, fov: 66, dist: 2.3, carDist: 0, polar: Math.PI / 2 - 0.34, height: 1.29, carHeight: 1.32, ahead: 0, eyeZ: 0.11 },
] as const;
const CAM = {
  height: CAM_H,
  distance: 5.5,
  polar: 1.35,
  recenter: 1.2,
  idle: 1.5,
};

// WASD theo hướng camera (kiểu góc nhìn thứ ba phổ biến): W = đi về phía trước màn hình, A/D = đi ngang; nhân vật
// tự quay mặt theo hướng đi. Camera KHÔNG xoay theo nhân vật quay (đó là thứ gây chóng mặt), chỉ tự về sau lưng
// từ từ khi đi thẳng bằng W một lúc.
const UP_AXIS = new THREE.Vector3(0, 1, 0);

const FORWARD_KEYS = new Set(["KeyW", "ArrowUp"]);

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
  interior,
  interiorRoom = 1,
  freeCam = false,
  onAvatarReady,
}: {
  /** Mã phòng (INTERIORS) khi mode = "interior": va chạm theo phòng đó. */
  interior?: string | null;
  /** Tầng đang đứng (cầu thang mỗi tầng chắn khác nhau). */
  interiorRoom?: number;
  /** Camera tự do (góc từ trên xuống ở lab): nhân vật không kéo/xoay camera theo mình. */
  freeCam?: boolean;
  /** Nhân vật chọn sẵn + màu (GET /characters/me). */
  character?: CharacterLook;
  onAvatarReady?: () => void;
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
}) {
  const hasBicycle = !!vehicle;
  const city = mode !== "farm";
  const indoor = mode === "interior";
  const [chatBubble, setChatBubble] = useState<string | null>(null);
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
        if (c.type === "chatBubble" && isSelf(c.playerId)) {
          if (chatTimerRef.current) clearTimeout(chatTimerRef.current);
          setChatBubble(c.text);
          chatTimerRef.current = setTimeout(() => {
            chatTimerRef.current = null;
            setChatBubble(null);
          }, c.durationMs ?? 5000);
        } else if (c.type === "playEmote" && isSelf(c.playerId)) {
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
        } else if (c.type === "toggleRide") {
          if (!cityRef.current) return;
          if (c.on === true && !canRideRef.current) {
            wantRideRef.current = true;
          } else {
            wantRideRef.current = false;
            if (canRideRef.current) setRiding((r) => c.on ?? !r);
          }
        } else if (c.type === "cycleRideView") {
          if (cityRef.current) rideView.current = (rideView.current + 1) % RIDE_VIEWS.length;
        }
      }),
    [bridge, selfPlayerId],
  );
  // Ngồi bàn Cung Giải Trí: nhân vật vào ghế, khoá đi lại, rời bàn thì đứng lại chỗ cũ
  const seat = useHallSeat(indoor ? selfPlayerId : undefined);
  const seatRef = useRef(seat);
  seatRef.current = seat;
  const standAt = useRef<THREE.Vector3 | null>(null);
  const [riding, setRiding] = useState(false);
  const ridingRef = useRef(false);
  ridingRef.current = riding;
  const cityRef = useRef(city);
  cityRef.current = city;
  const canRideRef = useRef(false);
  canRideRef.current = !!(city && hasBicycle);
  const wantRideRef = useRef(false);
  useEffect(() => {
    if (!city || !hasBicycle) {
      setRiding(false);
      return;
    }
    if (wantRideRef.current) {
      wantRideRef.current = false;
      setRiding(true);
    }
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (
        e.code !== "KeyB" ||
        e.repeat ||
        (el &&
          (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable))
      )
        return;
      setRiding((r) => !r);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [city, hasBicycle]);
  useEffect(() => {
    if (autoRide && city) setRiding(!!vehicle);
  }, [autoRide, city, vehicle]);
  // mã mẫu xe (giá/tốc độ/hình) và loại xe (chỗ ngồi, tay lái, cảm giác lái)
  const activeCode: VehicleCode = vehicle ?? "bicycle";
  const activeVehicle: VehicleKind = VEHICLES[activeCode]?.kind ?? "bicycle";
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
      rideView.current = (rideView.current + 1) % RIDE_VIEWS.length;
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
  const [moving, setMoving] = useState(false);
  const run = useRef(false); // đang giữ Shift
  const [running, setRunning] = useState(false);
  // Lái xe: vận tốc có dấu (m/s, âm = lùi) và độ nghiêng thân xe (rad)
  const rideV = useRef(0);
  const pushing = useRef(false);
  const pushCheck = useRef(1);
  const rideView = useRef(0);
  const viewBlend = useRef(0);
  const firstPersonRef = useRef(false);
  // tay lái: tiến dần tới hướng bấm A/D thay vì bẻ ngoặt ngay
  const steer = useRef(0);
  const lean = useRef(0);
  const wantLean = useRef(0);
  const yaw = useRef(spawnYaw); // mặc định quay mặt về phía nhà (-z) lúc vào
  const mountedCode = useRef<VehicleCode | null>(null);
  const { sendPosition, syncCam } = useCityPlayerSync(bridge, city, pos, yaw, rideV, target, setRiding);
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
      ...houseFootprint(houseLevel), COOP, ...BARNS, garageFoot(hasCar), ...(kennel ? [FARM_KENNEL_FOOT] : []),
      ...(orchard ? orchard.split(",") : []).map((code) => {
        const [x, , z] = FARM.orchard[code]!;
        return [x - 0.4, z - 0.4, x + 0.4, z + 0.4] as [number, number, number, number];
      }),
    ],
    [houseLevel, kennel, hasCar, orchard],
  );
  const fences = useMemo(() => solidFences(houseLevel), [houseLevel]);
  const ok = indoor
    ? (x: number, z: number) => interiorWalkable(interior ?? "", { x, y: z }, 0.3, interiorRoom)
    : city
    ? cityWalkable
    : (x: number, z: number) => walkable(x, z, rects, fences);
  const okRef = useRef(ok);
  okRef.current = ok;
  // Camera góc nhìn thứ ba (chế độ mặc định): đứng sau lưng, cao hơn đầu, nhìn chếch xuống. Tắt kéo dời (pan) để
  // camera luôn lấy nhân vật làm tâm; kéo chuột trái vẫn xoay quanh, lăn chuột vẫn zoom.
  useEffect(() => {
    if (!controls) return;
    controls.mouseButtons.right = CameraControlsImpl.ACTION.NONE;
    controls.touches.two = CameraControlsImpl.ACTION.TOUCH_DOLLY;
    controls.touches.three = CameraControlsImpl.ACTION.NONE;
    controls.moveTo(
      pos.x,
      CAM.height + (city ? citySurfaceHeight(pos.x, pos.z) : 0),
      pos.z,
      false,
    );
    controls.rotateTo(yaw.current + Math.PI, CAM.polar, false);
    controls.dollyTo(CAM.distance, false);
  }, [controls, pos]);
  useCameraColliders(controls, houseLevel, riding);

  usePlayerMovementKeys(held, run, target, walkRoute);

  useFrame(({ camera }, dt) => {
    const px = pos.x,
      pz = pos.z;
    const sitting = seatRef.current;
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
    if (!ridingRef.current || !city || indoor) mountedCode.current = null;
    else if (mountedCode.current !== activeCode) {
      const pose = { x: pos.x, y: pos.z, yaw: oldYaw };
      if (sweepHanoiVehicle(pose, pose, activeCode).hit) {
        ridingRef.current = false;
        setRiding(false);
      } else mountedCode.current = activeCode;
    }
    // kiểm vùng phố đi bộ 4 lần/giây (quét đoạn phố + mép hồ), không phải mỗi frame
    if ((pushCheck.current += dt) > 0.25) {
      pushCheck.current = 0;
      pushing.current = city && pushingInWalkingStreet({ x: pos.x, y: pos.z });
    }
    const onRaised = city && ridingRef.current && citySurfaceHeight(pos.x, pos.z) > RIDE_HANDLING.raisedAbove;
    const citySpeed = ridingRef.current
      ? Math.min(
          pushing.current
            ? Math.min(WORLD_CONFIG.walkSpeed, vehicleSpeed(activeCode, fuelM))
            : vehicleSpeed(activeCode, fuelM),
          onRaised ? RIDE_HANDLING.sidewalkSpeed : Infinity,
        )
      : run.current
        ? WORLD_CONFIG.runSpeed * 0.9
        : CITY_SPEED;
    const step =
      Math.min(dt, 0.05) *
      (city
        ? citySpeed
        : run.current
          ? WORLD_CONFIG.runSpeed
          : WORLD_CONFIG.walkSpeed);
    const dir = new THREE.Vector3();
    let stepNow = step;
    const driving =
      city && ridingRef.current && (held.current.size > 0 || Math.abs(rideV.current) > 0.05);
    if (driving) {
      const input = driveInput(held.current, rideV.current, steer.current, oldYaw, citySpeed, activeVehicle === "car", dt);
      rideV.current = input.velocity;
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
      const motion = moveCityVehicle(from, { x: pos.x + dir.x * stepNow, y: pos.z + dir.z * stepNow, yaw: want }, mountedCode.current, curb);
      pos.set(motion.pose.x, 0, motion.pose.y);
      yaw.current = motion.pose.yaw;
      rideV.current *= motion.speedScale;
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
    if (go && run.current !== running) setRunning(run.current);
    // Khi ngồi, server giữ vị trí đứng trước bàn.
    if (!sitting) sendPosition(controls?.azimuthAngle ?? 0, ridingRef.current, ridingRef.current && pushing.current);
    body.current?.position.copy(pos);
    // City slabs are raised above logical y=0. Only offset rendering, never the 2D network position.
    if (body.current && city)
      body.current.position.y = citySurfaceHeight(pos.x, pos.z) + 0.008;
    playerPos.copy(pos);
    // Xe hai bánh nghiêng vào cua
    lean.current += (wantLean.current - lean.current) * Math.min(1, dt * 6);
    if (body.current) body.current.rotation.set(0, yaw.current, lean.current, "YXZ");
    if (!controls || freeCamRef.current) return;
    // Lái xe: nội suy đồng bộ tâm nhìn, góc ngẩng, khoảng cách, FOV và near-plane khi chuyển V để mượt và không cắt cụt cánh tay
    const ride = city && ridingRef.current;
    const sp = Math.abs(rideV.current);
    const targetFirst = !!ride && RIDE_VIEWS[rideView.current]!.first;
    viewBlend.current = ride
      ? viewBlend.current + ((targetFirst ? 1 : 0) - viewBlend.current) * (1 - Math.exp(-8 * dt))
      : 0;
    const u = viewBlend.current;
    const v3 = RIDE_VIEWS[0];
    const v1 = RIDE_VIEWS[1];
    firstPersonRef.current = !!ride && u > 0.55;
    const fpDrop1 = v1.dist * Math.cos(v1.polar);
    const riderOffset = VEHICLE_RIDER[activeVehicle];
    const ahead3 = v3.ahead + sp * 0.5;
    const ahead1 = v1.dist * Math.sin(v1.polar);
    const ahead = ride ? v1.eyeZ * u + riderOffset.z + ahead3 * (1 - u) + ahead1 * u : 0;
    const h3 = activeVehicle === "car" ? v3.carHeight : v3.height;
    const h1 = activeVehicle === "car" ? v1.carHeight : v1.height;
    const targetY = ride ? h3 * (1 - u) + (h1 - fpDrop1) * u + riderOffset.y : CAM.height;
    const persp = camera as THREE.PerspectiveCamera;
    const wantFov = ride ? v3.fov + (v1.fov - v3.fov) * u + Math.min(1, sp / 13) * 12 : 40;
    const wantNear = ride && u > 0.12 ? 0.05 : 0.35;
    if (Math.abs(persp.fov - wantFov) > 0.05 || Math.abs(persp.near - wantNear) > 0.01) {
      if (Math.abs(persp.fov - wantFov) > 0.05) persp.fov += (wantFov - persp.fov) * Math.min(1, dt * 6);
      persp.near = wantNear;
      persp.updateProjectionMatrix();
    }
    // tâm camera bám nhân vật (không xoay); nội suy sẵn qua u nên chuyển góc nhìn không nhảy khựng
    if (pos.x !== px || pos.z !== pz || ride || syncCam.current) {
      syncCam.current = false;
      controls.moveTo(
        pos.x + Math.sin(yaw.current) * ahead,
        targetY + (city ? citySurfaceHeight(pos.x, pos.z) : 0),
        pos.z + Math.cos(yaw.current) * ahead,
        false,
      );
    }
    // người chơi kéo xoay: tính thời gian rảnh tay để chưa tự xoay về
    if (controls.currentAction !== CameraControlsImpl.ACTION.NONE)
      sinceDrag.current = 0;
    else sinceDrag.current += dt;
    // chỉ tự về sau lưng khi đang đi thẳng bằng W (không khi đi ngang/lùi — tránh vòng xoay) và đã rảnh tay một lúc
    const onlyForward =
      held.current.size > 0 &&
      [...held.current].every((k) => FORWARD_KEYS.has(k));
    // phải giữ riêng W đủ lâu (nhân vật đã quay mặt xong theo hướng camera) mới tự xoay: đổi từ đi ngang sang W
    // không làm camera xoay theo yaw còn đang quay dở (rẽ lệch ngoài ý muốn)
    forwardFor.current = onlyForward ? forwardFor.current + dt : 0;
    // Khi lái xe: chase-cam luôn bám mượt sau đuôi xe & giữ góc nhìn cố định thoáng mặt đường
    if (city && ridingRef.current) {
      const behind = yaw.current + Math.PI;
      const az = controls.azimuthAngle;
      const diff = Math.atan2(Math.sin(behind - az), Math.cos(behind - az));
      // camera thấp sau đuôi xe (~15° chúc xuống) để thấy mặt đường phía trước
      const wantPolar = v3.polar + (v1.polar - v3.polar) * u - (activeVehicle === "car" ? 0.03 : 0);
      controls.rotateTo(
        az + diff * Math.min(1, dt * 6),
        controls.polarAngle + (wantPolar - controls.polarAngle) * Math.min(1, dt * 6),
        false,
      );
      // điểm nhìn đã dời ra trước đầu xe `ahead3` m: lùi camera thêm đúng bấy nhiêu khi ở góc nhìn thứ 3
      const dist3 = v3.dist + (activeVehicle === "car" ? v3.carDist : 0) + ahead3;
      const wantDist = dist3 * (1 - u) + v1.dist * u;
      if (Math.abs(controls.distance - wantDist) > 0.02) {
        controls.dollyTo(
          controls.distance + (wantDist - controls.distance) * Math.min(1, dt * 8),
          false,
        );
      }
    } else if (
      forwardFor.current > CAM.idle &&
      (pos.x !== px || pos.z !== pz) &&
      sinceDrag.current > CAM.idle
    ) {
      const behind = yaw.current + Math.PI;
      const az = controls.azimuthAngle;
      const diff = Math.atan2(Math.sin(behind - az), Math.cos(behind - az));
      controls.rotateTo(
        az + diff * Math.min(1, dt * CAM.recenter),
        controls.polarAngle,
        false,
      );
    }
    // CameraControls tự update ở priority -1 (trước PlayerController): đồng bộ lại ngay với delta=0 để camera không trễ 1 frame khi chạy xe
    if (city && ridingRef.current) controls.update(0);
  });

  // Bấm xuống đất (không kéo xoay camera) thì đi tới chỗ bấm
  const onGround = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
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

  // shortcut: giữ tư thế idle khi đạp xe, thay khi có clip đạp xe
  const act: AvatarClip = riding || seat
    ? "driving"
    : moving
      ? running
        ? "run"
        : "walk"
      : (oneShot?.clip ?? "idle");
  const seatPose = riding ? vehicleRiderSeat(activeCode) : null;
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
      <group ref={body} name="local-player">
        {/* Dựng xe trước người lái để useFrame xoay cổ lái/bàn đạp hoàn tất trước khi RiderRig giải IK */}
        {riding && (
          <VehicleMesh kind={activeCode} speedRef={rideV} steerRef={steer} />
        )}
        {/* ô tô mô hình kín mui thì ẩn người lái; xe mui trần (openSeat) hiện người ngồi đúng ghế lái */}
        <group
          position-x={seatPose?.x ?? 0}
          position-y={seatPose?.y ?? 0}
          position-z={seatPose?.z ?? 0}
          visible={seatPose ? seatPose.visible : true}
        >
          <Suspense fallback={null}>
            <PresetAvatar
              preset={character?.preset}
              colors={character?.colors ?? CHARACTERS_CONFIG.presets[CHARACTERS_CONFIG.defaultPreset]!.defaultColors}
              clip={act}
              nonce={oneShot?.n}
              timeScale={city && moving && !riding ? 0.9 : 1}
              onFinished={() => setOneShot(null)}
              onReady={onAvatarReady}
            />
            <RiderRig hide={firstPersonRef} steer={steer} speed={rideV} vehicle={riding ? activeCode : null} />
          </Suspense>
        </group>
        {city && <OverheadBubble chat={chatBubble} emote={emote} baseY={2.2} />}
      </group>
    </>
  );
}
