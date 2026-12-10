// Khung chứa cảnh 3D cho trang chơi (task 19): renderer, ánh sáng theo giờ, mức đồ họa, kênh 2 chiều với HUD.
// Một Canvas cho cả vườn và phố (`place`): đổi cảnh bên trong để không phải khởi tạo lại WebGPU khi ra/vào phố.
import { Showroom } from "./interior/showroom";
import { GameHallRoom } from "./interior/game-hall";
import { DrivingGround } from "./interior/DrivingGround";
import { NpcShopRoom } from "./interior/NpcShopRoom";
import { LivestockLayer } from "./livestockLayer";
import { FarmKennel, PetBowls } from "./kennel";
import { FarmChest, FarmClick, FarmLogBoard, GardenBenches, FarmStove, HOUSE_UNLOCK, HouseScaffold } from "./farm-props";
import { Highlight } from "./highlight";
import { House } from "./house";
import { FARM } from "./farm";
import { FarmCountdown, FarmHoverLabels } from "./farm/FarmLabels";
import { FarmLayer } from "./farm/FarmLayer";
import { CITY_GATE, Surroundings } from "./surroundings";
import { Lamps } from "./lamps";
import { PondWater } from "./pond";
import { HomePets, setPetNamesShown, type PetReaction } from "./PetCompanion";
import { PlayerController } from "./player";
import { FarmNpcs } from "./npcs";
import { City } from "./city";
import { GatePortal } from "./gatePortal";
import { Flies, Well } from "./well";
import { Bathhouse } from "./bathhouse";
import { GarageShed } from "./garage-shed";
import { DRIVING_GROUND, INTERIORS, HANG_HANH, WEATHER, type VehicleCode } from "@avoria/game-config";
import type { CharacterLook, WorldWeather } from "@avoria/contracts";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,

} from "react";
import * as THREE from "three/webgpu";
import {
  Canvas,
  extend,
  useFrame,
  useThree,
} from "@react-three/fiber";
import { CameraControls } from "@react-three/drei";
import CameraControlsImpl from "camera-controls";
import { type FpsLimit, type GameBridge, type QualityPreference, type WalkView } from "./bridge";
import { usePlayerPos } from "./hooks/use-player-pos";
import { preloadPresetAvatar } from "./avatar/PresetAvatar";
import { initKtx2Loader } from "./gltf-ktx2";
import { JobMarkers } from "./job-markers";
import { HangHanhDistrict } from "./hanoi/hang-hanh/HangHanhDistrict";
import { HangHanhPost } from "./hanoi/hang-hanh/HangHanhScene";
import { WeatherRain } from "./WeatherRain";
import { Post, GAME_CAMERA_FAR, cityCameraFar, renderQuality, type Quality, Sky, lightAt, vnHour } from "./world";
import { useGameFrameLoop } from "./hooks/use-game-frame-loop";
import { useResolutionGovernor } from "./hooks/use-resolution-governor";
import { ContactShadows } from "./ContactShadows";
import { precompile } from "./hooks/use-precompiled";
import { createSceneProgress, waitForCompileProgress } from "./scene-progress";

const QUALITY_FALLBACK_KEY = "avoria.graphics-fallback";
const MOBILE_QUALITY_FALLBACK_KEY = "avoria.graphics-fallback.mobile";
const TOUCH_DEVICE_QUERY = "(pointer: coarse)";
const AUTO_START_QUALITY: Quality = "Trung";
const LIGHTER_QUALITY = { Cao: "Trung", Trung: "Thấp", Thấp: null } as const;
const SCENE_COMPILE_IDLE_MS = 2500;
const SCENE_COMPILE_MAX_MS = 8000;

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

/** Nền đang chạy + tên GPU; WebGPU trên Chrome giấu tên card nên có thể rỗng. */
export function rendererInfo(gl: THREE.WebGPURenderer) {
  const b = gl.backend as {
    isWebGPUBackend?: boolean;
    adapter?: {
      info?: { vendor?: string; architecture?: string; description?: string };
    };
    gl?: WebGLRenderingContext;
  };
  let gpu = "";
  if (b.isWebGPUBackend) {
    const i = b.adapter?.info;
    gpu =
      i?.description || [i?.vendor, i?.architecture].filter(Boolean).join(" ");
  } else if (b.gl) {
    const ext = b.gl.getExtension("WEBGL_debug_renderer_info");
    gpu = ext ? String(b.gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
  }
  return {
    backend: b.isWebGPUBackend ? ("WebGPU" as const) : ("WebGL2" as const),
    gpu,
  };
}

function Report({
  bridge,
  paused,
  limitFps,
  warmupKey,
  assetsReady,
  onWarmed,
  onWarmFrames,
  onProgress,
  warmed,
  quality,
  mobile,
  cameraFar,
  onDowngrade,
}: {
  bridge: GameBridge;
  paused: boolean;
  limitFps: FpsLimit;
  warmupKey: number;
  assetsReady: boolean;
  onWarmed: (key: number, painted: boolean) => void;
  onWarmFrames: (key: number) => void;
  onProgress: (key: number, percent: number, description: string) => void;
  warmed: boolean;
  quality: Quality;
  mobile: boolean;
  cameraFar: number;
  onDowngrade: () => void;
}) {
  const gl = useThree((s) => s.gl) as unknown as THREE.WebGPURenderer;
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const idle = useGameFrameLoop(paused, limitFps, mobile && warmed);
  const governor = useResolutionGovernor(renderQuality(quality, mobile), warmed && !paused, limitFps !== 30, onDowngrade, mobile, idle);
  useLayoutEffect(() => {
    camera.far = cameraFar;
    camera.updateProjectionMatrix();
  }, [camera, cameraFar]);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const frames = useRef(0);
  const readySent = useRef(false);
  const waitFrames = useRef(0);
  const finishWarmup = useRef<(() => void) | null>(null);

  useEffect(() => {
    let reportedAt = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      const { p95Ms, stutterCount } = governor.metrics();
      bridge.emit({
        type: "fps",
        fps: Math.round(frames.current * 1000 / (now - reportedAt)),
        drawCalls: gl.info.render.drawCalls,
        triangles: gl.info.render.triangles,
        frameP95Ms: p95Ms,
        stutterCount,
        effectiveDpr: gl.getPixelRatio(),
        dynamicScale: governor.scale,
        quality,
      });
      frames.current = 0;
      reportedAt = now;
    }, 1000);
    return () => clearInterval(id);
  }, [gl, bridge, governor, quality]);

  // Biên dịch shader WebGPU/TSL + chạy ấm 4 frame phía sau LoadingScreen.
  useEffect(() => {
    if (!assetsReady) return;
    let cancelled = false;
    let warming = false;
    let finished = false;
    let finishFrame = 0;
    const finish = (painted: boolean) => {
      if (cancelled || finished) return;
      finished = true;
      cancelAnimationFrame(finishFrame);
      warming = true;
      waitFrames.current = 0;
      finishWarmup.current = null;
      safety.stop();
      if (!readySent.current) {
        readySent.current = true;
        bridge.emit({ type: "ready", ...rendererInfo(gl) });
      }
      onWarmed(warmupKey, painted);
    };
    const warmFrames = () => {
      if (cancelled || warming) return;
      warming = true;
      onWarmFrames(warmupKey);
      if (pausedRef.current || document.hidden) {
        finish(false);
        return;
      }
      onProgress(warmupKey, 93, "Đang kiểm tra khung hình…");
      waitFrames.current = 4;
      finishWarmup.current = () => {
        finishFrame = requestAnimationFrame(() => finish(true));
      };
    };
    const onVisibilityChange = () => {
      if (document.hidden && warming) finish(false);
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    const safety = waitForCompileProgress(() => {
      if (!warming) performance.mark("avoria-scene-compile-timeout");
      if (pausedRef.current || document.hidden) {
        onWarmFrames(warmupKey);
        finish(false);
      }
      else warmFrames();
    }, SCENE_COMPILE_IDLE_MS, SCENE_COMPILE_MAX_MS);
    const run = async () => {
      onProgress(warmupKey, 78, "Đang chuẩn bị ánh sáng…");
      try {
        // Biên dịch cả vật ngoài khung nhìn: đi tới chỗ mới không phải dựng shader giữa khung hình
        await precompile(gl, scene, camera, scene, ({ loaded, total }) => {
          if (!cancelled && !warming && total > 0) {
            safety.progress(loaded);
            onProgress(warmupKey, 78 + 14 * loaded / total, "Đang chuẩn bị ánh sáng…");
          }
        });
      } catch {
        // WebGL2 fallback hoặc shader chưa sẵn sàng: vẫn cho qua sau vài frame warm-up
      }
      warmFrames();
    };
    void run();
    return () => {
      cancelled = true;
      safety.stop();
      cancelAnimationFrame(finishFrame);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      waitFrames.current = 0;
      finishWarmup.current = null;
    };
  }, [gl, scene, camera, bridge, warmupKey, assetsReady, onWarmed, onWarmFrames, onProgress]);

  useFrame(() => {
    frames.current++;
    if (waitFrames.current > 0) {
      waitFrames.current--;
      onProgress(warmupKey, 97 - waitFrames.current, "Đang kiểm tra khung hình…");
      if (waitFrames.current === 0) finishWarmup.current?.();
    }
  });
  return null;
}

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
    // bước khung bóng theo ô 2 m: dời từng chút mỗi frame làm viền bóng lăn tăn
    const cx = follow ? Math.round(playerPos.x / 2) * 2 : 0,
      cz = follow ? Math.round(playerPos.z / 2) * 2 : 0;
    l.position.set(cx + sun[0], sun[1], cz + sun[2]);
    l.target.position.set(cx, 0, cz);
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
  houseLevel = 1,
  houseBuildAt = null,
  cooking,
  visiting = false,
  place: nextPlace = "farm",
  interior: nextInterior,
  interiorRoom: nextInteriorRoom = 1,
  citySpawn,
  vehicle,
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
  prepareSceneBackground,
}: {
  bridge: GameBridge;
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
  weather?: Pick<WorldWeather, "season" | "weather">;
  character?: CharacterLook;
  /** Cấp nhà từ API: nhà, sân gạch, rào và va chạm dựng theo cấp này. */
  houseLevel?: 1 | 2 | 3;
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
  const [nextQuality, setQuality] = useState(() => savedQuality(initialQuality, fallbackKey));
  const [limitFps, setLimitFps] = useState(initialLimitFps);
  const [envEffects, setEnvEffects] = useState(initialEnvEffects);
  const [cropLabels, setCropLabels] = useState(initialCropLabels);
  const nextScene = useMemo(
    () => ({ place: nextPlace, interior: nextInterior, room: nextInteriorRoom, quality: nextQuality }),
    [nextPlace, nextInterior, nextInteriorRoom, nextQuality],
  );
  const [rendered, setRendered] = useState(() => ({ scene: nextScene, key: 0 }));
  const { place, interior, room: interiorRoom, quality } = rendered.scene;
  const interiorDef = place === "interior" && interior ? INTERIORS[interior] : undefined;
  const gameHall = interiorDef?.kind === "game_hall";
  const drivingGround = interiorDef?.kind === DRIVING_GROUND.kind;
  const examVehicle = drivingGround && interior !== DRIVING_GROUND.code;
  const avatarKey = `${rendered.key}:${character?.preset ?? ""}`;
  const [readyAvatarKey, setReadyAvatarKey] = useState<string>();
  const [readyGeometryKey, setReadyGeometryKey] = useState<number>();
  const [readyYardKey, setReadyYardKey] = useState<number>();
  const [readyLaneKey, setReadyLaneKey] = useState<number>();
  const [readyHallKey, setReadyHallKey] = useState<number>();
  const [warmedKey, setWarmedKey] = useState<number>();
  const drawingKey = useRef<number | undefined>(undefined);
  const onWarmFrames = useCallback((key: number) => {
    drawingKey.current = key;
  }, []);
  const canRender = useCallback(() => drawingKey.current === rendered.key, [rendered.key]);
  const onAvatarReady = useCallback(() => setReadyAvatarKey(avatarKey), [avatarKey]);
  const onCityGeometryReady = useCallback(() => setReadyGeometryKey(rendered.key), [rendered.key]);
  const onYardReady = useCallback(() => setReadyYardKey(rendered.key), [rendered.key]);
  const onLaneReady = useCallback(() => setReadyLaneKey(rendered.key), [rendered.key]);
  const onHallReady = useCallback(() => setReadyHallKey(rendered.key), [rendered.key]);
  const assetsReady = avatarKey === readyAvatarKey &&
    (place !== "city" || readyGeometryKey === rendered.key) &&
    (place !== "farm" || (readyYardKey === rendered.key && readyLaneKey === rendered.key)) &&
    (!gameHall || readyHallKey === rendered.key);
  useEffect(() => preloadPresetAvatar(character?.preset), [character?.preset]);
  const switchingArea = place !== nextPlace || interior !== nextInterior || interiorRoom !== nextInteriorRoom;
  const latestWarmup = useRef(0);
  const [sceneProgress] = useState(createSceneProgress);
  const loadingLabel = useRef<string | undefined>(undefined);
  const reportProgress = useCallback((key: number, percent: number, description: string, ready = false) => {
    if (key !== latestWarmup.current) return;
    const progress = sceneProgress(key, percent, ready);
    if (progress !== undefined) bridge.emit({ type: "sceneLoading", active: true, label: loadingLabel.current, description, progress });
  }, [bridge, sceneProgress]);
  const onCityGeometryProgress = useCallback((ratio: number) => {
    reportProgress(rendered.key, 24 + 52 * ratio, "Đang dựng phố…");
  }, [rendered.key, reportProgress]);
  useEffect(() => {
    if (assetsReady) return;
    const avatarReady = avatarKey === readyAvatarKey;
    const farmParts = Number(readyYardKey === rendered.key) + Number(readyLaneKey === rendered.key);
    const building = place === "farm" ? "Đang dựng vườn…" : place === "city" ? "Đang dựng phố…" : "Đang dựng khu vực…";
    reportProgress(rendered.key, 12 + (avatarReady ? 7 : 0) + (place === "farm" ? farmParts * 25 : 0), avatarReady || farmParts ? building : "Đang tải nhân vật…");
  }, [assetsReady, avatarKey, place, readyAvatarKey, readyLaneKey, readyYardKey, rendered.key, reportProgress]);
  const downgradeNotice = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (rendered.scene === nextScene) return;
    const key = ++latestWarmup.current;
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
    let apply = 0;
    const paint = requestAnimationFrame(() => {
      apply = requestAnimationFrame(async () => {
        if (switchingArea) await prepareSceneBackground?.().catch(() => {});
        if (!cancelled) setRendered({ scene: nextScene, key });
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(paint);
      cancelAnimationFrame(apply);
    };
  }, [prepareSceneBackground, rendered.scene, nextScene, switchingArea, reportProgress]);
  const onWarmed = useCallback((key: number, painted: boolean) => {
    if (key !== latestWarmup.current) return;
    setWarmedKey(key);
    if (painted) reportProgress(key, 100, "Đã sẵn sàng", true);
    let closed = false;
    const close = () => {
      if (closed || key !== latestWarmup.current) return;
      closed = true;
      bridge.emit({ type: "sceneLoading", active: false });
    };
    if (painted) {
      requestAnimationFrame(close);
      setTimeout(close, 120);
    }
    else close();
    if (downgradeNotice.current) {
      bridge.emit({ type: "notice", message: downgradeNotice.current });
      downgradeNotice.current = null;
    }
  }, [bridge, reportProgress]);

  // vào vườn lần đầu: giữa sân; vào lại từ phố: đứng cạnh luồng sáng ngoài ngõ
  const [wasCity, setWasCity] = useState(false);
  useEffect(() => {
    if (place === "city") setWasCity(true);
  }, [place]);
  const [cam, setCam] = useState({ speed: 1, invertY: false, fovDeg: initialFovDeg, walkView: initialWalkView });
  const [hour, setHour] = useState(vnHour);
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
  const onDeviceLost = useCallback(() => {
    bridge.emit({ type: "notice", message: "Mất kết nối card đồ họa, đang khôi phục…" });
    setTimeout(() => {
      const key = ++latestWarmup.current;
      loadingLabel.current = "Đang khôi phục đồ họa…";
      reportProgress(key, 12, "Đang tải nhân vật…");
      setRendered((r) => ({ scene: r.scene, key }));
      setCanvasKey((k) => k + 1);
    }, 1000);
  }, [bridge, reportProgress]);
  const onDeviceLostRef = useRef(onDeviceLost);
  onDeviceLostRef.current = onDeviceLost;
  // Ánh sáng đi theo giờ thật, cập nhật mỗi phút
  useEffect(() => {
    const id = setInterval(() => setHour(vnHour()), 60_000);
    return () => clearInterval(id);
  }, []);

  const outdoorWeather = place === "interior" ? undefined : weather;
  const L = lightAt(hour, outdoorWeather?.season, outdoorWeather?.weather.code);
  // độ tối làm tròn 0,02: ban ngày luôn 0 nên đèn/NPC/ao không vẽ lại; chạng vạng chỉ đổi theo bậc nhỏ
  const night = Math.round(L.night * 50) / 50;
  const Q = renderQuality(quality, mobile);
  const cameraFar = place === "city" && !topDown ? cityCameraFar(quality, mobile) : GAME_CAMERA_FAR;
  const hangHanh = place === "interior" && interior === HANG_HANH;
  const { x: spawnX, y: spawnY } = citySpawn ?? {};
  const spawn = useMemo<[number, number] | undefined>(
    () => spawnX === undefined || spawnY === undefined ? undefined : [spawnX, spawnY],
    [spawnX, spawnY],
  );
  return (
    <Canvas
      key={canvasKey}
      data-walk-surface={!drivingGround && !topDown ? "" : undefined}
      frameloop="never"
      shadows="percentage"
      dpr={1}
      camera={{ position: [10, 8, 14], fov: 40, near: 0.35, far: GAME_CAMERA_FAR }}
      style={{ background: L.fog }}
      gl={async (props) => {
        const r = new THREE.WebGPURenderer({
          ...(props as object),
          antialias: true,
          forceWebGL,
          powerPreference: "high-performance",
        });
        await r.init();
        r.onDeviceLost = () => onDeviceLostRef.current();
        initKtx2Loader(r);
        return r as never;
      }}
    >
      <ContactShadows enabled={place === "city" || Q.shadow === 0}>
      {place === "interior" && !hangHanh && !drivingGround && <color attach="background" args={["#334252"]} />}
      {place !== "interior" && (
        <>
          <color attach="background" args={[L.fog]} />
          <fog attach="fog" args={[L.fog, place === "city" ? (topDown ? 110 : Q.cityFog[0]) : 65, place === "city" ? (topDown ? 380 : Q.cityFog[1]) : 280]} />
          <Sky sun={L.sun} night={L.night} weather={outdoorWeather?.weather.code} />
          {envEffects && outdoorWeather?.weather.code === WEATHER.RAINY && <WeatherRain quality={quality} />}
          <hemisphereLight args={[L.hemiSky, "#6f7f52", L.hemi]} />
          <Sun follow={place === "city"} sun={L.sun} color={L.color} intensity={L.intensity} shadow={Q.shadow} shadowRefresh={Q.shadowRefresh} />
        </>
      )}
      {place === "interior" && interior ? (
        <>
          {hangHanh ? (
            <HangHanhDistrict bridge={bridge} hour={hour} shadowSize={Q.shadow} />
          ) : gameHall ? (
            <GameHallRoom bridge={bridge} code={interior} room={interiorRoom} onReady={onHallReady} />
          ) : drivingGround ? (
            <DrivingGround key={interior} code={interior} bridge={bridge} lowDetail={quality === "Thấp"} />
          ) : interiorDef?.kind === "npc_shop" ? (
            <NpcShopRoom bridge={bridge} code={interior} def={interiorDef} lowQuality={quality === "Thấp"} />
          ) : (
            <Showroom bridge={bridge} code={interior} />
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
          <MCity
            bridge={bridge}
            rain={outdoorWeather?.weather.code === WEATHER.RAINY}
            night={night}
            maxNear={quality === "Thấp" ? 12 : quality === "Cao" ? 28 : 24}
            lampLights={quality === "Thấp" ? 0 : quality === "Cao" ? 6 : 2}
            landmarkRange={Q.landmarkRange}
            landmarkShadow={Q.landmarkShadow}
            streamLandmarks={warmedKey === rendered.key}
            ambientTier={quality === "Thấp" ? undefined : quality}
            onGeometryReady={onCityGeometryReady}
            onGeometryProgress={onCityGeometryProgress}
          />
          <JobMarkers />
          <MPlayer
            fovDeg={cam.fovDeg}
            walkView={cam.walkView}
            key="city"
            mode="city"
            walkingPet={walkingPet}
            petReaction={walkingPet?.id && petReaction?.petId === walkingPet.id ? petReaction : undefined}
            freeCam={topDown}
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
          <FarmLayer bridge={bridge} houseLevel={houseLevel} quality={quality} night={night} castShadow={Q.shadow > 0} visiting={visiting} cropLabels={cropLabels} onGeometryReady={onYardReady} />
          <MSurroundings night={night} onReady={onLaneReady} />
          <GardenBenches bridge={bridge} />
          <MLamps night={night} spotLights={Q.farmSpotLights} portLights={Q.farmPortLights} />
          <MPond bridge={bridge} reflect={envEffects && quality === "Cao"} night={night} />
          <FarmClick bridge={bridge} prop="home" label="Nhà & Vườn" homeLevel={visiting ? undefined : houseLevel}>
            <MHouse position={FARM.house} level={houseLevel} />
          </FarmClick>
          {/* giàn giáo luôn bao khung nhà cấp 2-3 (7,2 × 4,5 m) vì nâng cấp chỉ đi lên */}
          {!visiting && houseBuildAt !== null && (
            <>
              <HouseScaffold position={FARM.house} width={7.2} depth={4.5} />
              <FarmCountdown position={[FARM.house[0], FARM.house[1] + 4.65, FARM.house[2]]} entries={[{ label: "Đang xây", finishAt: houseBuildAt }]} />
            </>
          )}
          {houseLevel >= HOUSE_UNLOCK.chest && (
            <FarmClick bridge={bridge} prop="chest" label="Nhà kho">
              <FarmChest position={FARM.chest} />
            </FarmClick>
          )}
          {houseLevel >= HOUSE_UNLOCK.kitchen && (
            <FarmClick bridge={bridge} prop="kitchen" label="Bếp nấu">
              <FarmStove position={FARM.stove} />
              {!visiting && !!stoveCountdowns?.length && (
                <FarmCountdown position={[FARM.stove[0], FARM.stove[1] + 1.55, FARM.stove[2]]} entries={stoveCountdowns} />
              )}
            </FarmClick>
          )}
          <FarmClick bridge={bridge} prop="farmLog" label="Nhật ký vườn">
            <FarmLogBoard position={FARM.logBoard} />
          </FarmClick>
          <LivestockLayer bridge={bridge} sleeping={night > 0.6} />
          <MNpcs bridge={bridge} night={night} />
          {guardDog && <FarmKennel bridge={!visiting || canCareVisitPets ? bridge : undefined} {...guardDog} reaction={petReaction} />}
          {homePets?.length ? (
            <HomePets pets={homePets} ownerName={homePetsOwner} bridge={!visiting || canCareVisitPets ? bridge : undefined}
              reaction={petReaction} clockOffset={guardDog?.clockOffset}
              renderBowl={(petId, fed) => <PetBowls petId={petId} fed={fed} bridge={!visiting || canCareVisitPets ? bridge : undefined} />} />
          ) : null}
          <Well bridge={bridge} position={FARM.well} />
          <Bathhouse bridge={bridge} position={FARM.bath} />
          <GarageShed bridge={bridge} vehicle={vehicle} hasCar={hasCar} night={night} castShadow={Q.shadow > 0} />
          <Highlight bridge={bridge} />
          <GatePortal bridge={bridge} at={FARM_PORTAL} to="city" />
          <MPlayer
            fovDeg={cam.fovDeg}
            walkView={cam.walkView}
            key="farm"
            kennel={!!guardDog}
            hasCar={hasCar}
            spawn={wasCity ? FARM_RETURN : undefined}
            spawnYaw={Math.PI}
            character={character}
            onAvatarReady={onAvatarReady}
            houseLevel={houseLevel}
            bridge={bridge}
          />
        </FarmHoverLabels>
      )}
      {envEffects && dirty && <Flies />}
      {/* makeDefault: PlayerController lấy controls để bám theo nhân vật */}
      <CameraControls
        makeDefault
        minDistance={2.5}
        azimuthRotateSpeed={cam.speed}
        polarRotateSpeed={cam.invertY ? -cam.speed : cam.speed}
        // trong phòng lùi tối đa 10 m; chế độ từ trên xuống cho zoom cao tới 260 m
        maxDistance={place === "interior" && !hangHanh ? 10 : topDown ? 260 : 20}
        maxPolarAngle={Math.PI / 2.15}
      />
      <TopDownCamera active={topDown} bridge={bridge} spawn={place === "city" ? citySpawn : undefined} />
      {envEffects && (hangHanh && Q.grade ? <HangHanhPost hour={hour} bloomOn={quality === "Cao"} /> : (Q.ao || Q.grade) && <Post aoOn={Q.ao} grade={Q.grade} canRender={canRender} />)}
      </ContactShadows>
      <Report bridge={bridge} paused={paused || switchingArea} limitFps={limitFps} warmupKey={rendered.key} assetsReady={assetsReady} onWarmed={onWarmed} onWarmFrames={onWarmFrames} onProgress={reportProgress} warmed={warmedKey === rendered.key} quality={quality} mobile={mobile} cameraFar={cameraFar} onDowngrade={onDowngrade} />
    </Canvas>
  );
});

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
