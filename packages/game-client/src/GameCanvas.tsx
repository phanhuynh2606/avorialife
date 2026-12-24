// Khung chứa cảnh 3D cho trang chơi (task 19): renderer, ánh sáng theo giờ, mức đồ họa, kênh 2 chiều với HUD.
// Một Canvas cho cả vườn và phố (`place`): đổi cảnh bên trong để không phải khởi tạo lại WebGPU khi ra/vào phố.
import { HomeInterior } from "./interior/HomeInterior";
import { RoomWarmup } from "./interior/RoomWarmup";
import type { RoomPiece } from "@avoria/game-config";
import type { RoomState } from "@avoria/contracts";
import { Showroom } from "./interior/showroom";
import { GameHallRoom } from "./interior/game-hall";
import { DrivingGround } from "./interior/DrivingGround";
import { NpcShopRoom } from "./interior/NpcShopRoom";
import { LivestockLayer } from "./livestockLayer";
import { FarmKennel, PetBowls } from "./kennel";
import { FarmChest, FarmClick, FarmLogBoard, GardenBenches, FarmStove, HOUSE_UNLOCK, HouseScaffold } from "./farm-props";
import { Highlight } from "./highlight";
import { House } from "./house";
import { FARM, houseSize } from "./farm";
import { potLine } from "./farm/layout";
import { FarmCountdown, FarmHoverLabels } from "./farm/FarmLabels";
import { FarmLayer } from "./farm/FarmLayer";
import { FarmMount } from "./farm/FarmMount";
import { CITY_GATE, Surroundings } from "./surroundings";
import { Lamps } from "./lamps";
import { PondWater } from "./pond";
import { HomePets, setPetNamesShown, type PetReaction } from "./PetCompanion";
import { PhotoMode } from "./PhotoMode";
import { PlayerController } from "./player";
import { FarmNpcs } from "./npcs";
import { City } from "./city";
import { GatePortal } from "./gatePortal";
import { Flies, Well } from "./well";
import { Bathhouse } from "./bathhouse";
import { GarageShed } from "./garage-shed";
import { DRIVING_GROUND, INTERIORS, HANG_HANH, HANG_HANH_ORIGIN, WEATHER, type VehicleCode } from "@avoria/game-config";
import type { RealtimeLook, WorldWeather } from "@avoria/contracts";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,

} from "react";
import { shadowSnap } from "./shadow-snap";
import { Rainbow } from "./Rainbow";
import * as THREE from "three/webgpu";
import {
  Canvas,
  extend,
  useFrame,
  useThree,
} from "@react-three/fiber";
import { CameraControls } from "@react-three/drei";
import CameraControlsImpl from "camera-controls";
import { type ColorPreset, type FpsLimit, type GameBridge, type QualityPreference, type WalkView } from "./bridge";
import { usePlayerPos } from "./hooks/use-player-pos";
import { preloadPresetAvatar } from "./avatar/PresetAvatar";
import { initKtx2Loader } from "./gltf-ktx2";
import { JobMarkers } from "./job-markers";
import { HangHanhDistrict } from "./hanoi/hang-hanh/HangHanhDistrict";
import { HangHanhPost, HangHanhSun } from "./hanoi/hang-hanh/HangHanhScene";
import { WeatherRain } from "./WeatherRain";
import { Post, GAME_CAMERA_FAR, cityCameraFar, renderQuality, type Quality, Sky, lightAt, vnHour } from "./world";
import { canKeepStreet } from "./CityRoot";
import { SceneWarmup } from "./SceneWarmup";
import { retainPipelines } from "./retain-pipelines";
export { rendererInfo } from "./SceneWarmup";
import { useCityPreload } from "./hooks/use-city-preload";
import { VehicleEffects } from "./vehicles/CarDetails";
import { TireTrails } from "./vehicles/TireTrails";
import { ContactShadows } from "./ContactShadows";

import { createPreparationProgress, createSceneProgress } from "./scene-progress";
import { schedulePreparation } from "./preparation-frame";
import { CanvasResizeObserver } from "./canvas-resize-observer";

const QUALITY_FALLBACK_KEY = "avoria.graphics-fallback";
const MOBILE_QUALITY_FALLBACK_KEY = "avoria.graphics-fallback.mobile";
const TOUCH_DEVICE_QUERY = "(pointer: coarse)";
const AUTO_START_QUALITY: Quality = "Trung";
const LIGHTER_QUALITY = { Cao: "Trung", Trung: "Thấp", Thấp: null } as const;



// Cờ bật khi đang chơi, xoá khi ẩn tab/đóng trang; còn cờ lúc mở lại = lần trước bị tắt đột ngột (thường là hết RAM/GPU)
const SESSION_OPEN_KEY = "avoria.session-open";
const crashedLastTime = (() => {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(SESSION_OPEN_KEY) !== null;
  } catch {
    return false;
  }
})();
function markSessionOpen(open: boolean) {
  try {
    if (open) localStorage.setItem(SESSION_OPEN_KEY, "1");
    else localStorage.removeItem(SESSION_OPEN_KEY);
  } catch {
    // Không lưu được thì chỉ mất tính năng tự hạ đồ họa.
  }
}

function savedQuality(preferred: QualityPreference, fallbackKey: string): Quality {
  if (preferred !== "auto") return preferred;
  if (crashedLastTime) {
    try {
      localStorage.setItem(fallbackKey, "auto:Thấp");
    } catch {
      // Vẫn hạ cho phiên này.
    }
    return "Thấp";
  }
  try {
    if (localStorage.getItem(fallbackKey) === "auto:Thấp") return "Thấp";
  } catch {
    // Cảnh vẫn chạy nếu trình duyệt chặn lưu cài đặt.
  }
  return AUTO_START_QUALITY;
}

extend(THREE as never);

// Phần không đổi theo giờ/chất lượng: giữ nguyên khi kéo thanh giờ hoặc qua mỗi phút (trước đây cả cảnh vẽ lại → giật)
const MSurroundings = memo(Surroundings);
const MHouse = memo(House);
const MPlayer = memo(PlayerController);
const MCity = memo(City);
const MNpcs = memo(FarmNpcs);
const MLamps = memo(Lamps);
const MPond = memo(PondWater);

// Luồng sáng "Ra Phố" đặt ngay lòng cổng sắt hai cột trắng đối diện ngõ (x = 18.26, z = 25.1)
const FARM_PORTAL: [number, number] = [CITY_GATE.x, CITY_GATE.z - 0.1];
const AREA_LOADING_LABELS = {
  city: "Đang vào phố…",
  farm: "Đang về vườn…",
  interior: "Đang chuyển khu vực…",
};
// Về từ phố: đứng trên ngõ trước cổng sắt, ngoài ARM_R (3.5 m) để không bị hút ngược ra phố
const FARM_RETURN: [number, number] = [CITY_GATE.x, 21.0];

/**
 * Nắng + bóng đổ. Ở phố bản đồ dài 600 m nên khung bóng ±20 m đi theo người chơi; trong vườn giữ cố định quanh vườn
 * như cũ (vườn vừa khung, bóng không trôi khi đi).
 */
function Sun({
  follow,
  sun,
  color,
  intensity,
  shadow,
  shadowRefresh,
}: {
  follow: boolean;
  sun: [number, number, number];
  color: string;
  intensity: number;
  shadow: number;
  shadowRefresh: 0 | 1 | 2;
}) {
  const light = useRef<THREE.DirectionalLight>(null);
  const playerPos = usePlayerPos();
  const scene = useThree((s) => s.scene);
  const [sx, sy, sz] = sun;
  const snap = useMemo(
    () => shadowSnap(new THREE.Vector3(sx, sy, sz), 40 / (shadow || 512)),
    [sx, sy, sz, shadow],
  );
  const refreshNext = useRef(true);
  useEffect(() => {
    const l = light.current;
    if (!l) return;
    scene.add(l.target);
    return () => void scene.remove(l.target);
  }, [scene, shadow]);
  useFrame(() => {
    const l = light.current;
    if (!l) return;
    if (follow && shadowRefresh === 2) {
      refreshNext.current = !refreshNext.current;
      l.shadow.needsUpdate = !refreshNext.current;
      if (!l.shadow.needsUpdate) return;
    } else {
      refreshNext.current = true;
    }
    const center = l.target.position.set(0, 0, 0);
    if (follow) {
      center.set(playerPos.x, 0, playerPos.z);
      if (shadow) snap(center);
    }
    l.position.set(sx, sy, sz).add(center);
    l.target.updateMatrixWorld();
  });
  return (
    <directionalLight
      ref={light}
      key={shadow > 0 ? 1 : 0}
      color={color}
      intensity={intensity}
      castShadow={shadow > 0}
      shadow-autoUpdate={!follow || shadowRefresh === 1}
      shadow-mapSize={[shadow || 512, shadow || 512]}
      shadow-camera-left={-20}
      shadow-camera-right={20}
      shadow-camera-top={20}
      shadow-camera-bottom={-20}
      shadow-bias={-0.0004}
    />
  );
}

/** `character`: nhân vật chọn sẵn + màu từ API (bỏ trống = nhân vật mặc định). */
export const GameCanvas = memo(function GameCanvas({
  bridge,
  forceWebGL = false,
  initialQuality = "Trung",
  initialLimitFps = 0,
  initialEnvEffects = true,
  initialFovDeg,
  initialWalkView,
  initialCropLabels = true,
  character,
  inscription,
  houseLevel = 1,
  houseBuildAt = null,
  cooking,
  visiting = false,
  place: nextPlace = "farm",
  interior: nextInterior,
  interiorRoom: nextInteriorRoom = 1,
  citySpawn,
  vehicle,
  vehiclePaint,
  vehicleUpgrades,
  vehiclePlate,
  hasCar = false,
  fuelM,
  autoRide,
  guardDog,
  homePets,
  homePetsOwner,
  canCareVisitPets,
  walkingPet,
  dirty = false,
  selfPlayerId,
  paused = false,
  topDown = false,
  weather,
  labHour,
  homeRoom, onLeaveHome, homeFloor, onHomeFloor, roomShop, roomDraft, onRoomDraft,
  prepareSceneBackground,
}: {
  bridge: GameBridge;
  homeRoom?: RoomState;
  homeFloor?: number;
  onHomeFloor?: (floor: number) => void;
  roomShop?: boolean;
  roomDraft?: RoomPiece;
  onRoomDraft?: (piece: RoomPiece) => void;
  onLeaveHome?: () => void;
  prepareSceneBackground?: () => Promise<void>;
  /** Mức đồ họa lưu sẵn từ localStorage để khởi tạo đúng ngay lần đầu, không phải compile lại 2 lần. */
  initialQuality?: QualityPreference;
  initialEnvEffects?: boolean;
  initialFovDeg?: number;
  initialWalkView?: WalkView;
  initialCropLabels?: boolean;
  initialLimitFps?: FpsLimit;
  /** Dừng vòng render (vd đang mở bàn minigame 3D) để không chạy song song 2 cảnh 3D trên máy yếu. */
  paused?: boolean;
  /** Góc nhìn từ trên cao (dùng cho /lab/city để quan sát toàn thành phố). */
  topDown?: boolean;
  forceWebGL?: boolean;
  weather?: Pick<WorldWeather, "season" | "weather" | "rainbowEndsAt"> & Partial<Pick<WorldWeather, "serverNow">>;
  labHour?: number;
  character?: RealtimeLook;
  /** Cấp nhà từ API: nhà, sân gạch, rào và va chạm dựng theo cấp này. */
  houseLevel?: 1 | 2 | 3;
  inscription?: string | null;
  /** Thời điểm hoàn tất theo đồng hồ máy khách, đã trừ độ lệch giờ server. */
  houseBuildAt?: number | null;
  cooking?: readonly { label: string; finishAt: number }[];
  visiting?: boolean;
  /** Cảnh đang ở: vườn nhà hoặc ngoài phố. */
  place?: "farm" | "city" | "interior";
  /** Mã phòng trong nhà (INTERIORS) khi place = "interior". */
  interior?: string | null;
  /** Tầng đang đứng trong Cung Giải Trí (1 = tầng trệt). */
  interiorRoom?: number;
  /** Chỗ đứng ngoài phố server trả trong zone:snapshot (toạ độ bản đồ). */
  citySpawn?: { x: number; y: number; riding?: boolean; vehicleYaw?: number };
  /** Xe đang chọn (null = chưa có xe) và số mét còn chạy được. */
  vehiclePaint?: import("@avoria/game-config").VehiclePaint;
  vehicleUpgrades?: import("@avoria/game-config").VehicleUpgradeLevels;
  vehiclePlate?: string;
  vehicle?: VehicleCode | null;
  /** Người chơi đã sở hữu ít nhất 1 ô tô → lán xe ở vườn tự mở rộng. */
  hasCar?: boolean;
  fuelM?: number;
  autoRide?: boolean;
  homePets?: Parameters<typeof HomePets>[0]["pets"];
  /** Chủ vườn đang xem (mình hoặc nhà bạn): dòng "Bạn thân của {chủ}" trên nhãn thú cưng. */
  homePetsOwner?: string | null;
  canCareVisitPets?: boolean;
  walkingPet?: Parameters<typeof PlayerController>[0]["walkingPet"];
  guardDog?: Omit<Parameters<typeof FarmKennel>[0], "bridge" | "reaction">;
  /** Thanh Sạch sẽ dưới ngưỡng bẩn: ruồi bay quanh nhân vật. */
  dirty?: boolean;
  selfPlayerId?: string;
}) {
  const preferredQuality = useRef(initialQuality);
  const [mobile] = useState(() => typeof window !== "undefined" && window.matchMedia(TOUCH_DEVICE_QUERY).matches);
  const fallbackKey = mobile ? MOBILE_QUALITY_FALLBACK_KEY : QUALITY_FALLBACK_KEY;
  const stoveCountdowns = useMemo(
    () => cooking?.map((dish) => ({ ...dish, done: "Món đã chín" })),
    [cooking],
  );
  const [stoveLit, setStoveLit] = useState(false);
  useEffect(() => {
    const left = Math.max(0, ...(cooking ?? []).map((dish) => dish.finishAt)) - Date.now();
    setStoveLit(left > 0);
    if (left <= 0) return;
    const out = setTimeout(() => setStoveLit(false), left);
    return () => clearTimeout(out);
  }, [cooking]);
  const [nextQuality, setQuality] = useState(() => savedQuality(initialQuality, fallbackKey));
  const [limitFps, setLimitFps] = useState(initialLimitFps);
  const [colorPreset, setColorPreset] = useState<ColorPreset>("default");
  const [envEffects, setEnvEffects] = useState(initialEnvEffects);
  const [cropLabels, setCropLabels] = useState(initialCropLabels);
  const nextScene = useMemo(
    () => ({ place: nextPlace, interior: nextInterior, room: nextInteriorRoom, quality: nextQuality }),
    [nextPlace, nextInterior, nextInteriorRoom, nextQuality],
  );
  const [rendered, setRendered] = useState(() => ({ scene: nextScene, key: 0, parked: false, resumed: false }));
  const { place, interior, room: interiorRoom, quality } = rendered.scene;
  const interiorDef = place === "interior" && interior ? INTERIORS[interior] : undefined;
  const gameHall = interiorDef?.kind === "game_hall";
  const drivingGround = interiorDef?.kind === DRIVING_GROUND.kind;
  const examVehicle = drivingGround && interior !== DRIVING_GROUND.code;
  const avatarKey = `${rendered.key}:${character?.outfit.body ?? ""}`;
  const [readyAvatarKey, setReadyAvatarKey] = useState<string>();
  const [readyGeometryKey, setReadyGeometryKey] = useState<number>();
  const [readyYardKey, setReadyYardKey] = useState<number>();
  const [readyLaneKey, setReadyLaneKey] = useState<number>();
  const [readyHallKey, setReadyHallKey] = useState<number>();
  const [readyDistrictKey, setReadyDistrictKey] = useState<number>();
  const [readyShowroomKey, setReadyShowroomKey] = useState<number>();
  const [warmedKey, setWarmedKey] = useState<number>();
  const drawingKey = useRef<number | undefined>(undefined);
  const onWarmFrames = useCallback((key: number, enabled = true) => {
    if (enabled) drawingKey.current = key;
    else if (drawingKey.current === key) drawingKey.current = undefined;
  }, []);
  const canRender = useCallback(() => drawingKey.current === rendered.key, [rendered.key]);
  const onAvatarReady = useCallback(() => setReadyAvatarKey(avatarKey), [avatarKey]);
  const onCityGeometryReady = useCallback(() => setReadyGeometryKey(rendered.key), [rendered.key]);
  const onYardReady = useCallback(() => setReadyYardKey(rendered.key), [rendered.key]);
  const onLaneReady = useCallback(() => setReadyLaneKey(rendered.key), [rendered.key]);
  const onHallReady = useCallback(() => setReadyHallKey(rendered.key), [rendered.key]);
  const onDistrictReady = useCallback(() => setReadyDistrictKey(rendered.key), [rendered.key]);
  const onShowroomReady = useCallback(() => setReadyShowroomKey(rendered.key), [rendered.key]);
  const assetsReady = avatarKey === readyAvatarKey &&
    (place !== "city" || readyGeometryKey === rendered.key) &&
    (place !== "farm" || (readyYardKey === rendered.key && readyLaneKey === rendered.key)) &&
    (!gameHall || readyHallKey === rendered.key) &&
    (place !== "interior" || interiorDef?.kind !== "showroom" || readyShowroomKey === rendered.key) &&
    (interior !== HANG_HANH || place !== "interior" || readyDistrictKey === rendered.key);
  useEffect(() => preloadPresetAvatar(character?.outfit), [character?.outfit]);
  const switchingArea = place !== nextPlace || interior !== nextInterior || interiorRoom !== nextInteriorRoom;
  const latestWarmup = useRef(0);
  const [sceneProgress] = useState(createSceneProgress);
  const [preparationProgress] = useState(createPreparationProgress);
  const loadingLabel = useRef<string | undefined>(undefined);
  const lastReport = useRef<{ key: number; progress: number; description: string } | undefined>(undefined);
  const reportProgress = useCallback((key: number, percent: number, description: string, ready = false) => {
    if (key !== latestWarmup.current) return;
    const progress = sceneProgress(key, percent, ready);
    const previous = lastReport.current;
    const same = progress === undefined && previous?.key === key && previous.progress === Math.round(percent) && previous.description !== description;
    if (progress !== undefined || same) {
      const next = progress ?? previous!.progress;
      lastReport.current = { key, progress: next, description };
      bridge.emit({ type: "sceneLoading", active: true, label: loadingLabel.current, description, progress: next });
    }
  }, [bridge, sceneProgress]);
  const onCityGeometryProgress = useCallback((ratio: number) => {
    const percent = preparationProgress(rendered.key, { geometry: ratio });
    if (percent !== undefined) reportProgress(rendered.key, percent, "Đang dựng phố…");
  }, [rendered.key, reportProgress, preparationProgress]);
  const onAssetProgress = useCallback((key: number, ratio: number, description: string) => {
    const percent = preparationProgress(key, { assets: ratio });
    if (percent !== undefined) reportProgress(key, percent, description);
  }, [preparationProgress, reportProgress]);
  useEffect(() => {
    if (assetsReady || rendered.resumed) return;
    const avatarReady = avatarKey === readyAvatarKey;
    const farmParts = Number(readyYardKey === rendered.key) + Number(readyLaneKey === rendered.key);
    const building = place === "farm" ? "Đang dựng vườn…" : place === "city" ? "Đang dựng phố…" : "Đang dựng khu vực…";
    const percent = preparationProgress(rendered.key, { avatar: avatarReady, ...(place === "farm" ? { geometry: farmParts / 2 } : place !== "city" ? { geometry: 1 } : {}) });
    if (percent !== undefined) reportProgress(rendered.key, percent, avatarReady || farmParts ? building : "Đang tải nhân vật…");
  }, [assetsReady, rendered.resumed, avatarKey, place, readyAvatarKey, readyLaneKey, readyYardKey, rendered.key, reportProgress, preparationProgress]);
  const downgradeNotice = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (rendered.scene === nextScene) return;
    const key = ++latestWarmup.current;
    const sameQuality = rendered.scene.quality === nextScene.quality;
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    const parked = sameQuality && nextScene.place === "interior" &&
      canKeepStreet(nextScene.interior, mobile, memory) &&
      (rendered.parked || (place === "city" && warmedKey === rendered.key));
    if (sameQuality && rendered.parked && nextScene.place === "city") {
      setRendered({ scene: nextScene, key, parked: false, resumed: true });
      setReadyGeometryKey(key);
      onWarmFrames(key);
      setWarmedKey(key);
      bridge.emit({ type: "sceneLoading", active: false });
      return;
    }
    let label = "Đang đổi đồ họa…";
    let description = `Áp dụng chế độ ${nextScene.quality}`;
    if (switchingArea) {
      const changingFloor =
        nextScene.place === "interior" &&
        rendered.scene.place === "interior" &&
        nextScene.interior === rendered.scene.interior &&
        nextScene.room !== rendered.scene.room;
      const interiorName = nextScene.interior ? INTERIORS[nextScene.interior]?.name : undefined;
      label = changingFloor
        ? `Đang chuyển đến Tầng ${nextScene.room}…`
        : nextScene.place === "interior" && interiorName
          ? `Đang vào ${interiorName}…`
          : AREA_LOADING_LABELS[nextScene.place];
      description = "Đang tải nhân vật…";
    }
    // Báo màn chờ trước khi trình duyệt vẽ để hộp thoại không lóe giữa hai cảnh.
    loadingLabel.current = label;
    reportProgress(key, 12, description);

    // Chừa một lần paint cho màn chờ trước khi dựng scene hoặc đổi pipeline.
    let cancelled = false;
    let cancelApply = () => {};
    const cancelPaint = schedulePreparation(() => {
      cancelApply = schedulePreparation(async () => {
        if (switchingArea) await prepareSceneBackground?.().catch(() => {});
        if (!cancelled) setRendered({ scene: nextScene, key, parked, resumed: false });
      });
    });
    return () => {
      cancelled = true;
      cancelPaint();
      cancelApply();
    };
  }, [prepareSceneBackground, rendered, nextScene, switchingArea, reportProgress, mobile, place, warmedKey, bridge, onWarmFrames]);
  const cancelClose = useRef<(() => void) | null>(null);
  const onWarmed = useCallback((key: number, painted: boolean) => {
    if (key !== latestWarmup.current) return;
    cancelClose.current?.();
    setWarmedKey(key);
    if (painted) reportProgress(key, 100, "Đã sẵn sàng", true);
    let closed = false;
    const close = () => {
      if (closed || key !== latestWarmup.current) return;
      closed = true;
      bridge.emit({ type: "sceneLoading", active: false });
    };
    if (painted) {
      const frame = requestAnimationFrame(close);
      const timer = setTimeout(close, 120);
      cancelClose.current = () => {
        cancelAnimationFrame(frame);
        clearTimeout(timer);
      };
    }
    else close();
    if (downgradeNotice.current) {
      bridge.emit({ type: "notice", message: downgradeNotice.current });
      downgradeNotice.current = null;
    }
  }, [bridge, reportProgress]);

  // vào vườn lần đầu: giữa sân; vào lại từ phố: đứng cạnh luồng sáng ngoài ngõ
  const [wasCity, setWasCity] = useState(false);
  // vừa ra khỏi nhà: đứng trước hiên, tới khi rời vườn
  const [wasHome, setWasHome] = useState(false);
  useEffect(() => {
    if (place === "city") setWasCity(true);
    if (place !== "farm") setWasHome(false);
    else if (homeRoom) setWasHome(true);
  }, [place, homeRoom]);
  const [cam, setCam] = useState({ speed: 1, invertY: false, fovDeg: initialFovDeg, walkView: initialWalkView });
  const [liveHour, setHour] = useState(vnHour);
  const hour = labHour ?? liveHour;
  const [petReaction, setPetReaction] = useState<PetReaction>();
  const onDowngrade = useCallback(() => {
    const lighter = LIGHTER_QUALITY[quality];
    if (preferredQuality.current !== "auto" || !lighter || quality !== nextQuality) return;
    try {
      localStorage.setItem(fallbackKey, `auto:${lighter}`);
    } catch {
      // Vẫn hạ preset cho phiên đang chơi.
    }
    downgradeNotice.current = `Đã tự giảm đồ họa xuống mức ${lighter} để game chạy mượt hơn.`;
    setQuality(lighter);
  }, [fallbackKey, quality, nextQuality]);
  useEffect(() => bridge.onCommand((cmd) => {
    if (cmd.type === "setQuality" && cmd.quality !== preferredQuality.current) {
      preferredQuality.current = cmd.quality;
      downgradeNotice.current = null;
      try {
        localStorage.removeItem(fallbackKey);
      } catch {
        // Vẫn áp dụng lựa chọn của người chơi cho phiên hiện tại.
      }
      setQuality(cmd.quality === "auto" ? AUTO_START_QUALITY : cmd.quality);
    }
    if (cmd.type === "setFpsLimit") setLimitFps(cmd.limit);
    if (cmd.type === "setCamera") setCam({ speed: cmd.speed, invertY: cmd.invertY, fovDeg: cmd.fovDeg, walkView: cmd.walkView });
    if (cmd.type === "setColorPreset") setColorPreset(cmd.preset);
    if (cmd.type === "setEnvironmentEffects") setEnvEffects(cmd.enabled);
    if (cmd.type === "setCropLabels") setCropLabels(cmd.show);
    if (cmd.type === "setPetNames") setPetNamesShown(cmd.show);
    if (cmd.type === "petReaction") setPetReaction(cmd);
  }), [bridge, fallbackKey]);
  useEffect(() => {
    if (!petReaction) return;
    const timer = setTimeout(() => setPetReaction(undefined), 1300);
    return () => clearTimeout(timer);
  }, [petReaction]);
  useEffect(() => {
    if (crashedLastTime && initialQuality === "auto")
      bridge.emit({ type: "notice", message: "Lần trước game bị tắt đột ngột nên đã tự chuyển đồ họa Thấp. Có thể đổi lại trong Cài đặt." });
    const sync = () => markSessionOpen(!document.hidden);
    sync();
    // reload không phát visibilitychange nên cần thêm pagehide
    const close = () => markSessionOpen(false);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pagehide", close);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pagehide", close);
      markSessionOpen(false);
    };
  }, [bridge, initialQuality]);
  // Mất GPU (driver reset, máy hết VRAM, WebGL context lost): dựng lại renderer, state game ở HUD giữ nguyên
  const [canvasKey, setCanvasKey] = useState(0);
  const recoveryTimer = useRef<number | undefined>(undefined);
  const onDeviceLost = useCallback(() => {
    if (recoveryTimer.current !== undefined) return;
    bridge.emit({ type: "notice", message: "Mất kết nối card đồ họa, đang khôi phục…" });
    recoveryTimer.current = window.setTimeout(() => {
      recoveryTimer.current = undefined;
      const key = ++latestWarmup.current;
      loadingLabel.current = "Đang khôi phục đồ họa…";
      reportProgress(key, 12, "Đang tải nhân vật…");
      setRendered((r) => ({ scene: r.scene, key, parked: false, resumed: false }));
      setCanvasKey((k) => k + 1);
    }, 1000);
  }, [bridge, reportProgress]);
  const onDeviceLostRef = useRef<(() => void) | null>(onDeviceLost);
  useLayoutEffect(() => {
    onDeviceLostRef.current = onDeviceLost;
    return () => {
      onDeviceLostRef.current = null;
      clearTimeout(recoveryTimer.current);
      recoveryTimer.current = undefined;
      cancelClose.current?.();
    };
  }, [onDeviceLost]);
  // Ánh sáng đi theo giờ thật, cập nhật mỗi phút
  useEffect(() => {
    const id = setInterval(() => setHour(vnHour()), 60_000);
    return () => clearInterval(id);
  }, []);

  // Three caches the fog shader node by object identity across room visits.
  const [fog] = useState(() => new THREE.Fog("#ffffff"));
  const outdoorWeather = place === "interior" ? undefined : weather;
  const L = lightAt(hour, outdoorWeather?.season, outdoorWeather?.weather.code);
  // độ tối làm tròn 0,02: ban ngày luôn 0 nên đèn/NPC/ao không vẽ lại; chạng vạng chỉ đổi theo bậc nhỏ
  const night = Math.round(L.night * 50) / 50;
  const Q = renderQuality(quality, mobile);
  useEffect(() => {
    bridge.emit({ type: "colorGrading", available: envEffects && Q.grade });
  }, [bridge, envEffects, Q.grade]);
  const cameraFar = place === "city" && !topDown ? cityCameraFar(quality, mobile) : GAME_CAMERA_FAR;
  const hangHanh = place === "interior" && interior === HANG_HANH;
  useCityPreload(bridge, place === "farm" && warmedKey === rendered.key && quality !== "Thấp" && !mobile && !switchingArea && !paused);
  const { x: spawnX, y: spawnY } = citySpawn ?? {};
  const spawn = useMemo<[number, number] | undefined>(
    () => spawnX === undefined || spawnY === undefined ? undefined : [spawnX, spawnY],
    [spawnX, spawnY],
  );
  return (
    <Canvas
      key={canvasKey}
      resize={{ polyfill: CanvasResizeObserver }}
      data-walk-surface={!roomShop && !drivingGround && !topDown ? "" : undefined}
      frameloop="never"
      shadows="percentage"
      dpr={1}
      camera={{ position: [10, 8, 14], fov: 40, near: 0.35, far: GAME_CAMERA_FAR }}
      // Nhãn <Html> trong cảnh có z-index riêng; tách lớp để chúng luôn nằm dưới HUD.
      style={{ background: L.fog, isolation: "isolate" }}
      gl={async (props) => {
        const r = new THREE.WebGPURenderer({
          ...(props as object),
          antialias: true,
          forceWebGL,
          powerPreference: "high-performance",
        });
        await r.init();
        retainPipelines(r);
        r.onDeviceLost = () => onDeviceLostRef.current?.();
        initKtx2Loader(r);
        return r as never;
      }}
    >
      <PhotoMode bridge={bridge} canRender={canRender} zone={interior || place}>
      <VehicleEffects.Provider value={quality !== "Thấp"}>
      <TireTrails rain={outdoorWeather?.weather.code === WEATHER.RAINY} enabled={place === "city" && quality !== "Thấp"}>
      <ContactShadows enabled={place === "city" || Q.shadow === 0}>
      {homeRoom && onLeaveHome && (
        <HomeInterior onAvatarReady={onAvatarReady} floor={homeFloor} setFloor={onHomeFloor} shop={roomShop} draft={roomDraft} move={onRoomDraft} room={homeRoom} character={character} night={night} bridge={bridge} leave={onLeaveHome} pet={walkingPet}/>
      )}
      {/* Ở trong nhà thì ẩn vườn chứ không tháo, để bước ra là thấy ngay. */}
      <group visible={!homeRoom}>
      {place === "interior" && !hangHanh && !drivingGround && <color attach="background" args={["#334252"]} />}
      {place !== "interior" && !homeRoom && (
        <>
          <color attach="background" args={[L.fog]} />
          <primitive object={fog} attach="fog" color={L.fog} near={place === "city" ? (topDown ? 110 : Q.cityFog[0]) : 65} far={place === "city" ? (topDown ? 380 : Q.cityFog[1]) : 280} />
          {envEffects && outdoorWeather?.weather.code === WEATHER.RAINY && <WeatherRain quality={quality} city={place === "city"} />}
        </>
      )}
      {/* Keep shadow-map identities across rooms; cached bindings must never reference destroyed depth textures. */}
      <group visible={place !== "interior"}>
        {place === "city" && outdoorWeather?.rainbowEndsAt && outdoorWeather.serverNow && (
          <Rainbow sun={L.sun} end={outdoorWeather.rainbowEndsAt} now={outdoorWeather.serverNow} />
        )}
        <Sky light={L} weather={outdoorWeather?.weather.code}
          reflect={quality === "Thấp" || (place === "interior" && interiorDef?.kind === "showroom") ? undefined : place === "interior" || homeRoom ? 0 : 1} />
        {/* Giá trị theo giờ phải đi qua prop: args đổi thì R3F dựng lại đèn → mọi material dựng lại shader, giật mỗi phút */}
        <hemisphereLight args={["#ffffff", "#a39474", 1]} color={L.hemiSky} intensity={L.hemi} />
        <Sun follow={place === "city"} sun={L.sun} color={L.color} intensity={L.intensity} shadow={Q.shadow} shadowRefresh={Q.shadowRefresh} />
      </group>
      <group visible={hangHanh}>
        <HangHanhSun hour={hour} offset={HANG_HANH_ORIGIN} shadowSize={Q.shadow} />
      </group>
      {(place === "city" || rendered.parked) && (
        <MCity
          active={place === "city"}
          bridge={bridge}
          rain={outdoorWeather?.weather.code === WEATHER.RAINY}
          night={night}
          maxNear={quality === "Thấp" ? 12 : quality === "Cao" ? 28 : 24}
          lampLights={quality === "Thấp" ? 0 : quality === "Cao" ? 6 : 2}
          landmarkRange={Q.landmarkRange}
          landmarkShadow={Q.landmarkShadow}
          streamLandmarks={rendered.parked || warmedKey === rendered.key}
          deferDetails={mobile && quality === "Thấp"}
          ambientTier={quality}
          onGeometryReady={onCityGeometryReady}
          onGeometryProgress={onCityGeometryProgress}
        />
      )}
      {place === "interior" && interior ? (
        <>
          {hangHanh ? (
            <HangHanhDistrict bridge={bridge} hour={hour} shadowSize={Q.shadow} onReady={onDistrictReady} externalSun />
          ) : gameHall ? (
            <GameHallRoom bridge={bridge} code={interior} room={interiorRoom} onReady={onHallReady} />
          ) : drivingGround ? (
            <DrivingGround key={`ground:${interior}`} code={interior} bridge={bridge} lowDetail={quality === "Thấp"} />
          ) : interiorDef?.kind === "npc_shop" ? (
            <NpcShopRoom bridge={bridge} code={interior} def={interiorDef} lowQuality={quality === "Thấp"} />
          ) : (
            <Showroom bridge={bridge} code={interior} onReady={onShowroomReady} />
          )}
          <MPlayer
            fovDeg={cam.fovDeg}
            walkView={cam.walkView}
            key={interior}
            mode="interior"
            interior={interior}
            interiorRoom={interiorRoom}
            spawn={spawn}
            spawnYaw={drivingGround ? citySpawn?.vehicleYaw : hangHanh ? 0 : Math.PI}
            autoRide={examVehicle && citySpawn?.riding}
            vehiclePaint={examVehicle ? vehiclePaint : undefined} vehicleUpgrades={examVehicle ? vehicleUpgrades : undefined} vehiclePlate={examVehicle ? vehiclePlate : undefined}
            vehicle={examVehicle ? vehicle : undefined}
            fuelM={examVehicle ? fuelM : undefined}
            character={character}
            onAvatarReady={onAvatarReady}
            bridge={bridge}
            selfPlayerId={selfPlayerId}
          />
        </>
      ) : place === "city" ? (
        <>
          <JobMarkers />
          <MPlayer
            fovDeg={cam.fovDeg}
            walkView={cam.walkView}
            key="city"
            mode="city"
            walkingPet={walkingPet}
            petReaction={walkingPet?.id && petReaction?.petId === walkingPet.id ? petReaction : undefined}
            freeCam={topDown}
            vehiclePaint={vehiclePaint} vehicleUpgrades={vehicleUpgrades} vehiclePlate={vehiclePlate}
            vehicle={vehicle}
            fuelM={fuelM}
            night={night}
            rain={outdoorWeather?.weather.code === WEATHER.RAINY}
            autoRide={autoRide || citySpawn?.riding}
            spawn={spawn}
            spawnYaw={citySpawn?.vehicleYaw}
            character={character}
            onAvatarReady={onAvatarReady}
            bridge={bridge}
            selfPlayerId={selfPlayerId}
          />
        </>
      ) : (
        <FarmHoverLabels>
          <FarmMount>
            <group>
              <FarmLayer bridge={bridge} houseLevel={houseLevel} quality={quality} night={night} castShadow={Q.shadow > 0} visiting={visiting} cropLabels={cropLabels} onGeometryReady={onYardReady} />
              <MSurroundings low={quality === "Thấp"} night={night} onReady={onLaneReady} />
              <GardenBenches bridge={bridge} />
              <MLamps night={night} spotLights={Q.farmSpotLights} portLights={Q.farmPortLights} />
              <MPond bridge={bridge} reflect={envEffects && quality === "Cao"} night={night} />
            </group>
            <group>
              <FarmClick bridge={bridge} prop="home" label="Nhà & Vườn" homeLevel={visiting ? undefined : houseLevel}>
                <MHouse inscription={inscription} position={FARM.house} level={houseLevel} cooking={stoveLit} />
              </FarmClick>
              {/* giàn giáo bao khung nhà của cấp sắp xây */}
              {!homeRoom && !visiting && houseBuildAt !== null && (
                <>
                  <HouseScaffold position={FARM.house} size={houseSize(houseLevel + 1)} />
                  <FarmCountdown position={[FARM.house[0], FARM.house[1] + houseSize(houseLevel + 1).height + 0.4, FARM.house[2]]} entries={[{ label: "Đang xây", finishAt: houseBuildAt }]} />
                </>
              )}
              {houseLevel >= HOUSE_UNLOCK.chest && (
                <FarmClick bridge={bridge} prop="chest" label="Nhà kho">
                  <FarmChest position={FARM.chest} />
                </FarmClick>
              )}
              {houseLevel >= HOUSE_UNLOCK.kitchen && (
                <FarmClick bridge={bridge} prop="kitchen" label="Bếp nấu">
                  <FarmStove position={FARM.stove} cooking={stoveLit} />
                  {!homeRoom && !visiting && !!stoveCountdowns?.length && (
                    <FarmCountdown position={[FARM.stove[0], FARM.stove[1] + 1.55, FARM.stove[2]]} entries={stoveCountdowns} />
                  )}
                </FarmClick>
              )}
              <FarmClick bridge={bridge} prop="farmLog" label="Nhật ký vườn">
                <FarmLogBoard position={FARM.logBoard} />
              </FarmClick>
            </group>
            <group>
              <LivestockLayer bridge={bridge} sleeping={night > 0.6} />
              <MNpcs bridge={bridge} night={night} />
              {!homeRoom && guardDog && <FarmKennel bridge={!visiting || canCareVisitPets ? bridge : undefined} {...guardDog} reaction={petReaction} />}
              {!homeRoom && homePets?.length ? (
                <HomePets pets={homePets} ownerName={homePetsOwner} bridge={!visiting || canCareVisitPets ? bridge : undefined}
                  reaction={petReaction} clockOffset={guardDog?.clockOffset}
                  renderBowl={(petId, fed) => <PetBowls petId={petId} fed={fed} bridge={!visiting || canCareVisitPets ? bridge : undefined} />} />
              ) : null}
            </group>
            <group>
              <Well bridge={bridge} position={FARM.well} />
              <Bathhouse bridge={bridge} position={FARM.bath} />
              <GarageShed vehiclePaint={vehiclePaint} vehiclePlate={vehiclePlate} bridge={bridge} vehicle={vehicle} hasCar={hasCar} night={night} castShadow={Q.shadow > 0} />
              <Highlight bridge={bridge} />
              <GatePortal bridge={bridge} at={FARM_PORTAL} to="city" />
              {!homeRoom && <MPlayer
                fovDeg={cam.fovDeg}
                walkView={cam.walkView}
                key="farm"
                immediateAvatar={wasHome}
                kennel={!!guardDog}
                hasCar={hasCar}
                spawn={wasHome ? [FARM.house[0], potLine(houseLevel) + 0.9] : wasCity ? FARM_RETURN : undefined}
                spawnYaw={Math.PI}
                character={character}
                onAvatarReady={onAvatarReady}
                houseLevel={houseLevel}
                bridge={bridge}
              />}
            </group>
          </FarmMount>
        </FarmHoverLabels>
      )}
      {!homeRoom && envEffects && dirty && <Flies />}
      {/* makeDefault: PlayerController lấy controls để bám theo nhân vật */}
      {!homeRoom && <CameraControls
        makeDefault
        minDistance={2.5}
        azimuthRotateSpeed={cam.speed}
        polarRotateSpeed={cam.invertY ? -cam.speed : cam.speed}
        // trong phòng lùi tối đa 10 m; chế độ từ trên xuống cho zoom cao tới 260 m
        maxDistance={place === "interior" && !hangHanh ? 10 : topDown ? 260 : 20}
        maxPolarAngle={Math.PI / 2.15}
      />}
      <TopDownCamera active={topDown} bridge={bridge} spawn={place === "city" ? citySpawn : undefined} />
      </group>
      {envEffects && (hangHanh && Q.grade ? <HangHanhPost colorPreset={colorPreset} hour={hour} bloomOn={quality === "Cao"} canRender={canRender} /> : (Q.ao || Q.grade) && <Post colorPreset={colorPreset} aoOn={Q.ao} grade={Q.grade} canRender={canRender} />)}
      </ContactShadows>
      </TireTrails>
      </VehicleEffects.Provider>
      </PhotoMode>
      {place === "farm" && !homeRoom && warmedKey === rendered.key && !switchingArea && !paused && <RoomWarmup level={houseLevel} />}
      <DirectSceneRender active={!envEffects || (!Q.ao && !Q.grade)} canRender={canRender} />
      <SceneWarmup resumed={rendered.resumed} bridge={bridge} paused={paused || switchingArea} limitFps={limitFps} warmupKey={rendered.key} assetsReady={assetsReady} onWarmed={onWarmed} onWarmFrames={onWarmFrames} onProgress={reportProgress} onAssetProgress={onAssetProgress} warmed={warmedKey === rendered.key} quality={quality} mobile={mobile} cameraFar={cameraFar} indoor={place === "interior"} city={place === "city"} onDowngrade={onDowngrade} />
    </Canvas>
  );
});

function DirectSceneRender({ active, canRender }: { active: boolean; canRender: () => boolean }) {
  useFrame(({ gl, scene, camera }) => {
    if (active && canRender()) gl.render(scene, camera);
  }, 1);
  return null;
}

/**
 * Góc nhìn từ trên xuống: kéo chuột trái/1 ngón để dời camera đi khắp bản đồ, chuột phải xoay, lăn chuột zoom.
 * Tắt chế độ thì báo tâm camera qua bridge (trang lab đưa nhân vật tới đó) rồi trả nút chuột như cũ.
 */
function TopDownCamera({ active, bridge, spawn }: { active: boolean; bridge: GameBridge; spawn?: { x: number; y: number } }) {
  const controls = useThree((s) => s.controls) as unknown as CameraControlsImpl | null;
  const playerPos = usePlayerPos();
  const wasActive = useRef(false);
  useEffect(() => {
    if (!controls) return;
    const x = spawn?.x ?? playerPos.x;
    const z = spawn?.y ?? playerPos.z;
    const { left, right } = controls.mouseButtons;
    const one = controls.touches.one;
    if (active) {
      controls.setLookAt(x, 85, z + 38, x, 0, z, false);
      controls.mouseButtons.left = CameraControlsImpl.ACTION.TRUCK;
      controls.mouseButtons.right = CameraControlsImpl.ACTION.ROTATE;
      controls.touches.one = CameraControlsImpl.ACTION.TOUCH_TRUCK;
      // dời theo mặt đất (không theo mặt phẳng màn hình) để kéo là đi ngang bản đồ, không chúi xuống đất
      controls.verticalDragToForward = true;
    } else if (wasActive.current) {
      const t = controls.getTarget(new THREE.Vector3());
      bridge.emit({ type: "topDownLook", x: t.x, z: t.z });
      controls.verticalDragToForward = false;
      controls.setLookAt(x, 6.5, z + 11, x, 1.4, z, true);
    }
    wasActive.current = active;
    return () => {
      if (!active) return;
      controls.mouseButtons.left = left;
      controls.mouseButtons.right = right;
      controls.touches.one = one;
    };
  }, [active, bridge, controls, playerPos, spawn?.x, spawn?.y]);
  return null;
}
