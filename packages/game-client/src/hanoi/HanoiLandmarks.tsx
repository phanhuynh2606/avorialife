import { FOUNTAIN_SCALE } from "./city-prop-placements";
import { LANDMARK_TRIM } from "./landmark-lighting";
import { HANOI_MODELS } from "@avoria/assets-manifest";
import {
  FISHING_CONFIG,
  HANOI_MAP,
  HANOI_OFFSET,
  HANOI_PARK_LANDMARKS,
  HANOI_WELCOME_ARCH,
  HANOI_WELCOME_ARCHES,
  LICENSE_CENTER_POI,
  NAM_HUONG_POSE,
  HANOI_SURFACE,
  type HanoiConvenienceStoreDef,
  NPC_EXTERIORS,
  SERVICE_BUILDINGS,
  THAP_BUT,
  WARD_OFFICE_FRAME,
  serviceBuildingFrame,
} from "@avoria/game-config";
import { useGLTF } from "@react-three/drei";
import { attachKtx2 } from "../gltf-ktx2";
import { useFrame, useThree } from "@react-three/fiber";
import {
  memo,
  type ReactNode,
  startTransition,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as THREE from "three/webgpu";
import { useDispose } from "../hooks/use-dispose";
import { disposeModelObjects } from "../dispose-model-objects";
import { usePlayerPos } from "../hooks/use-player-pos";
import type { GameBridge } from "../bridge";
import { LANDMARK_HYSTERESIS, LANDMARK_LOOKAHEAD_SPEED, landmarkIsFar, landmarkLookaheadScore, preloadLandmarks } from "./landmark-lookahead";
import { extendBuildingBase } from "./geo-utils";
import { LANDMARK_BUILDERS, TRANG_TIEN_PLAZA } from "./landmarks";
import { EXTRA_LANDMARKS } from "./landmarks-extended";
import { fountainWaterMaterial } from "./lake";
import { createWelcomeBanner, WELCOME_BANNER_MATERIAL } from "./hanoi-welcome-banner";
import { precompile, scheduleBackgroundCompile } from "../hooks/use-precompiled";

type LandmarkName = keyof typeof HANOI_MODELS | `npc_${(typeof NPC_EXTERIORS)[number]["code"]}`;
const LANDMARK_MODELS: Readonly<Partial<Record<LandmarkName, string>>> = HANOI_MODELS;

const MONUMENTS = new Set(["tuong_dai_ly_thai_to", "cam_tu_quan", "tuong_duc_me", "dai_vua_le", "dong_kinh_nghia_thuc"]);

// Các đế này nằm một phần hoặc toàn bộ trên nền đất thấp hơn điểm đặt GLB.
const RAISED_BASES = new Set<LandmarkName>([
  "bao_ha_noi_moi",
  "kem_trang_tien",
  "cot_moc_km0",
  "thap_but",
  "thap_hoa_phong",
  "dai_vua_le",
  "cam_tu_quan",
]);

/** Tải công trình GLB dựng đúng tỉ lệ 1:1 theo mét (gốc tâm đáy, +Z mặt tiền), tăng nhẹ phát sáng khi đêm. */
const MeterLandmarkGlb = memo(function MeterLandmarkGlb({
  name,
  scene,
  position,
  rotationY,
  scaleX = 1,
  subtitle,
  walkIn,
  night = 0,
  castShadow,
  visible,
  onReady,
}: {
  name: LandmarkName;
  scene: THREE.Object3D;
  position: [number, number, number];
  rotationY: number;
  scaleX?: number;
  subtitle?: string;
  walkIn?: HanoiConvenienceStoreDef;
  night?: number;
  castShadow: boolean;
  visible: boolean;
  onReady: (compiled?: boolean) => void;
}) {
  const get = useThree((state) => state.get);
  const floorY = position[1];
  const resources = useMemo(() => {
    const banner = subtitle ? createWelcomeBanner(subtitle) : undefined;
    const clone = scene.clone(true);
    const trim = LANDMARK_TRIM[name]?.();
    let spray: THREE.MeshBasicNodeMaterial | undefined;
    // Resolve transforms once instead of walking up the hierarchy for each mesh.
    clone.updateMatrixWorld(true);
    const meshList: THREE.Mesh[] = [];
    const shadowCasters = new Set<THREE.Mesh>();
    const size = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const list: { mat: THREE.MeshStandardMaterial; base: number }[] = [];
    const facadeWash = new Set<THREE.MeshStandardMaterial>();
    const clonedMats = new Map<THREE.Material, THREE.Material>();
    const bases: THREE.BufferGeometry[] = [];
    clone.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.receiveShadow = true;
      meshList.push(o);
      if (o.userData.name === "Aerated water") {
        spray ??= fountainWaterMaterial();
        o.material = spray;
        return;
      }
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      if (RAISED_BASES.has(name) && o.geometry.boundingBox!.min.y === 0) {
        // Giữ nguyên mép vát 2–5 cm để mặt dưới tối màu không bị kéo dài. Tháp Bút có chân đá tự nhiên.
        const bevel = name === "thap_but" ? 0 : 0.05;
        o.geometry = extendBuildingBase(o.geometry.clone(), floorY, bevel);
        bases.push(o.geometry);
      }
      scale.setFromMatrixScale(o.matrixWorld);
      o.geometry.boundingBox!.getSize(size).multiply(scale);
      if (!(o.material instanceof THREE.Material && o.material.transparent) &&
          Math.max(Math.abs(size.x * scaleX), Math.abs(size.y), Math.abs(size.z)) >= MIN_LANDMARK_SHADOW_SIZE)
        shadowCasters.add(o);
      const src = o.material;
      if (src instanceof THREE.MeshStandardMaterial && src.emissiveIntensity > 0) {
        let copy = clonedMats.get(src) as THREE.MeshStandardMaterial | undefined;
        if (!copy) {
          copy = src.clone();
          // Hắt sáng có màu theo atlas đá, đồng, không làm sáng nền trong suốt.
          if (!src.transparent && !src.emissiveMap && src.map && (trim || MONUMENTS.has(name))) {
            copy.emissiveMap = src.map;
            copy.emissive.set("#ffe0b2");
            facadeWash.add(copy);
          }
          if (banner && src.name === WELCOME_BANNER_MATERIAL) {
            copy.map = banner;
            copy.emissiveMap = banner;
          }
          clonedMats.set(src, copy);
          list.push({ mat: copy, base: src.emissiveIntensity });
        }
        o.material = copy;
      }
    });
    const edge = trim && new THREE.MeshBasicMaterial({ vertexColors: true });
    if (trim && edge) {
      const mesh = new THREE.Mesh(trim, edge);
      clone.add(mesh);
      meshList.push(mesh);
    }
    return {
      model: clone,
      meshes: meshList,
      shadowCasters,
      emissives: list,
      banner,
      spray,
      edge,
      trim,
      facadeWash,
      bases,
    };
  }, [scene, subtitle, scaleX, name, floorY]);
  const { model, meshes, shadowCasters, emissives } = resources;

  useDispose(
    resources,
    ({ model, banner, emissives, spray, edge, trim, bases }) => {
      bases.forEach((geometry) => geometry.dispose());
      edge?.dispose();
      trim?.dispose();
      spray?.dispose();
      disposeModelObjects(model);
      banner?.dispose();
      emissives.forEach(({ mat }) => mat.dispose());
    },
  );

  useLayoutEffect(() => {
    for (const mesh of meshes) {
      mesh.castShadow = castShadow && shadowCasters.has(mesh);
      if (!walkIn) mesh.userData.camBlock = visible;
    }
  }, [meshes, shadowCasters, castShadow, visible, walkIn]);

  useLayoutEffect(() => {
    let active = true;
    const prepare = async () => {
      await Promise.resolve();
      if (!active) return;
      const { gl, camera, scene: targetScene } = get();
      // The parent stays hidden while precompile traverses this model directly.
      const compiled = await precompile(gl, model, camera, targetScene);
      if (active) onReady(compiled);
    };
    scheduleBackgroundCompile(prepare);
    return () => { active = false; };
  }, [get, model, onReady]);

  useEffect(() => {
    resources.edge?.color.setScalar(0.72 + night * 0.89);
    const boost = 1 + night * 2.2;
    for (const { mat, base } of emissives) mat.emissiveIntensity = resources.facadeWash.has(mat) ? night * 0.42 : base * boost;
  }, [emissives, night, resources]);

  const render = (
    <group visible={visible}>
      <primitive
        name={`hanoi:${name}`}
        object={model}
        position={position}
        rotation-y={rotationY}
        scale-x={name === "dong_kinh_nghia_thuc" ? FOUNTAIN_SCALE : scaleX}
        scale-z={name === "dong_kinh_nghia_thuc" ? FOUNTAIN_SCALE : 1}
        dispose={null}
      />
    </group>
  );
  return walkIn
    ? <HideInsideStore store={walkIn} meshes={meshes} streamedVisible={visible}>{render}</HideInsideStore>
    : render;
});

export const LANDMARK_MOUNT_R = 250;
const MIN_LANDMARK_SHADOW_SIZE = 0.35;
export const LANDMARK_SHADOW_R = 120;
const LANDMARK_OVERVIEW_Y = 160;
const FIRST_STREAM_DELAY_MS = 500;
const STREAM_COOLDOWN_MS = 150;
const SLOW_FRAME_SECONDS = 0.025;
const MAX_STREAM_DEFERRAL_MS = 1000;
const STREET_ENTRANCE_LOAD_R = 40;
// Dựng ấm trước các công trình GLB ngay quanh điểm vào phố trong lúc màn chờ còn che.
const SPAWN_PREWARM_R = 75;

interface MeterLandmarkEntry {
  name: LandmarkName;
  position: [number, number, number];
  rotationY: number;
  scaleX?: number;
  subtitle?: string;
  walkIn?: HanoiConvenienceStoreDef;
  streetEntrance?: boolean;
}

const GLB_LANDMARK_IDS = new Set([
  "buu_dien",
  "trang_tien_plaza",
  "nha_tho_lon",
  "bac_bo_phu",
  "nha_bat_giac",
  "mua_roi",
  "den_ba_kieu",
  "trien_lam_trang_tien",
  "apricot_hotel",
  "rap_cong_nhan",
  "dinh_nam_huong",
  "tuong_duc_me",
  "dai_vua_le",
  "cam_tu_quan",
  "kem_trang_tien",
  "bao_ha_noi_moi",
  "cot_moc_km0",
  "dong_kinh_nghia_thuc",
]);

/** Các công trình biểu tượng & tượng đài GLB (21 mục, lazy-mount & shadow theo mức đồ họa) + công trình dựng code còn lại. */
interface HanoiLandmarksProps {
  bridge?: GameBridge;
  night?: number;
  mountRange?: number;
  shadowRange?: number;
  streamEnabled?: boolean;
}

type VisibleLandmark = {
  far: boolean;
  entry: MeterLandmarkEntry;
  shadow: boolean;
  atStreetEntrance: boolean;
};

function HideInsideStore({ store, meshes, streamedVisible, children }: {
  store: HanoiConvenienceStoreDef;
  meshes: readonly THREE.Mesh[];
  streamedVisible: boolean;
  children: ReactNode;
}) {
  const group = useRef<THREE.Group>(null);
  const blocksCamera = useRef(false);
  const player = usePlayerPos();
  const cos = Math.cos(store.rotY), sin = Math.sin(store.rotY);
  useFrame(() => {
    if (!group.current) return;
    const x = player.x - HANOI_OFFSET.x - store.x;
    const z = player.z - HANOI_OFFSET.y - store.y;
    const width = x * cos - z * sin;
    const depth = x * sin + z * cos;
    const outside = !(Math.abs(width) < store.width / 2 + .25 &&
      depth > -store.depth / 2 - .1 && depth < store.depth / 2 + .25);
    group.current.visible = outside;
    const block = outside && streamedVisible;
    if (blocksCamera.current !== block) {
      blocksCamera.current = block;
      for (const mesh of meshes) mesh.userData.camBlock = block;
    }
  });
  return <group ref={group}>{children}</group>;
}

function landmarkUrl(entry: MeterLandmarkEntry) {
  return LANDMARK_MODELS[entry.name] ?? `/models/city/${entry.name}.glb`;
}

interface LandmarkStream {
  entry: MeterLandmarkEntry;
  far: boolean;
}

function LandmarkModel({
  far,
  entry,
  shadow,
  visible,
  night,
  onReady,
}: {
  entry: MeterLandmarkEntry;
  far: boolean;
  shadow: boolean;
  visible: boolean;
  night: number;
  onReady: (entry: MeterLandmarkEntry, hasFar: boolean, compiled?: boolean) => void;
}) {
  const { scene, scenes } = useGLTF(landmarkUrl(entry), false, true, attachKtx2);
  const hasFar = scenes[1]?.name === "Far";
  const ready = useCallback((compiled?: boolean) => onReady(entry, hasFar, compiled), [entry, hasFar, onReady]);
  return (
    <MeterLandmarkGlb
      {...entry}
      scene={far && hasFar ? scenes[1]! : scene}
      night={night}
      visible={visible}
      castShadow={shadow}
      onReady={ready}
    />
  );
}

export const HanoiLandmarks = memo(function HanoiLandmarks({
  bridge,
  night = 0,
  mountRange = LANDMARK_MOUNT_R,
  shadowRange = LANDMARK_SHADOW_R,
  streamEnabled = true,
}: HanoiLandmarksProps) {
  const webGL = useThree(({ gl }) => "backend" in gl && gl.backend instanceof THREE.WebGLBackend);
  const groupRef = useRef<THREE.Group>(null);
  const cameraLocal = useMemo(() => new THREE.Vector3(), []);
  const cameraForward = useMemo(() => new THREE.Vector3(), []);
  const inverseWorld = useMemo(() => new THREE.Matrix4(), []);
  const lastCamera = useMemo(() => new THREE.Vector3(Infinity, 0, 0), []);
  // Đổi mức đồ họa Thấp/Trung/Cao buộc cập nhật lại bán kính mount & shadow ngay frame kế tiếp
  useEffect(() => {
    lastCamera.x = Infinity;
  }, [lastCamera, mountRange, shadowRange]);

  const glbEntries = useMemo<MeterLandmarkEntry[]>(() => {
    const mapLandmarks = HANOI_MAP.landmarks ?? [];
    const byMap = (id: string) => mapLandmarks.find((l) => l.id === id);
    const byExtra = (id: string) => EXTRA_LANDMARKS.find((l) => l.id === id);
    const out: MeterLandmarkEntry[] = [
      ...HANOI_WELCOME_ARCHES.map((arch): MeterLandmarkEntry => ({
        name: "cong_chao_ha_noi",
        position: [arch.x, HANOI_SURFACE.sidewalk, arch.y],
        rotationY: arch.rotY,
        scaleX: arch.span / (2 * HANOI_WELCOME_ARCH.pierOffset),
        subtitle: arch.subtitle,
      })),
      {
        name: "trang_tien_plaza",
        position: [TRANG_TIEN_PLAZA.x, HANOI_SURFACE.ground, TRANG_TIEN_PLAZA.y],
        rotationY: TRANG_TIEN_PLAZA.rotY,
      },
      ...(["thap_hoa_phong", "tuong_dai_ly_thai_to"] as const).map((name): MeterLandmarkEntry => {
        const { x, y, rotY } = HANOI_PARK_LANDMARKS[name];
        return { name, position: [x, HANOI_SURFACE.greenery, y], rotationY: rotY };
      }),
      {
        name: "thap_but",
        position: [THAP_BUT.tower.x, HANOI_SURFACE.footway, THAP_BUT.tower.y],
        rotationY: THAP_BUT.rotY,
      },
    ];
    const buuDien = byMap("buu_dien");
    if (buuDien) {
      // Bưu điện Hà Nội trong OSM bị lệch +13° so với tim phố Đinh Tiên Hoàng (-97.12°)
      out.push({
        name: "buu_dien_ha_noi",
        position: [buuDien.x, HANOI_SURFACE.ground, buuDien.y],
        rotationY: (-97.12 * Math.PI) / 180,
      });
    }
    for (const [id, name] of [
      ["nha_tho_lon", "nha_tho_lon"],
      ["mua_roi", "mua_roi_thang_long"],
    ] as const) {
      const l = byMap(id);
      if (l) out.push({ name, position: [l.x, HANOI_SURFACE.ground, l.y], rotationY: (l.angle * Math.PI) / 180 });
    }
    for (const id of [
      "bac_bo_phu",
      "nha_bat_giac",
      "den_ba_kieu",
      "trien_lam_trang_tien",
      "apricot_hotel",
      "rap_cong_nhan",
      "dinh_nam_huong",
      "tuong_duc_me",
      "dai_vua_le",
      "cam_tu_quan",
      "kem_trang_tien",
      "bao_ha_noi_moi",
      "cot_moc_km0",
      "dong_kinh_nghia_thuc",
    ] as const) {
      const l = byExtra(id);
      if (!l) continue;
      const pose = id === "dinh_nam_huong" ? NAM_HUONG_POSE : l;
      out.push({ name: id, position: [pose.x, HANOI_SURFACE[l.surface], pose.y], rotationY: pose.rotY, scaleX: l.scaleX ?? 1 });
    }
    const ward = WARD_OFFICE_FRAME;
    out.push({
      name: "npc_van_phong_phuong",
      position: [ward.center.x, HANOI_SURFACE.ground, ward.center.y],
      rotationY: ward.yaw,
    });
    // Các mẫu GLB có cùng gốc tâm đáy và trục +Z như khung va chạm.
    for (const exterior of NPC_EXTERIORS) {
      const frame = serviceBuildingFrame(exterior);
      const center = frame.at(0, exterior.d / 2);
      out.push({
        name: `npc_${exterior.code}`,
        position: [center.x, HANOI_SURFACE[exterior.base], center.y],
        rotationY: frame.yaw,
        walkIn: exterior.walkIn,
        // WebGL2 compiles facade shadows synchronously if the entrance streams in after warmup.
        streetEntrance: exterior.code === LICENSE_CENTER_POI.code ||
          (webGL && (exterior.doorWidth !== undefined || !!exterior.walkIn)),
      });
    }
    for (const [code, name] of [
      ["tra_da_ba_tu", "npc_tra_da_ba_tu"],
      [FISHING_CONFIG.poi, "npc_khu_cau_ca"],
      [FISHING_CONFIG.eastPoi, "npc_choi_cau_bo_dong"],
      ["ben_tau", "npc_ben_tau"],
    ] as const) {
      const sb = SERVICE_BUILDINGS.find((b) => b.code === code);
      if (!sb) continue;
      const f = serviceBuildingFrame(sb);
      const rad = f.yaw;
      out.push({
        name,
        position: [f.front.x - Math.sin(rad) * (sb.d / 2), HANOI_SURFACE[sb.base], f.front.y - Math.cos(rad) * (sb.d / 2)],
        rotationY: f.yaw,
      });
    }
    return out;
  }, [webGL]);

  // Giới hạn landmark hiển thị và đổ bóng theo khoảng cách tới camera.
  const [visibleGlbs, setVisibleGlbs] = useState<VisibleLandmark[]>([]);
  const nearby = useRef<VisibleLandmark[]>([]);
  const nearbyEntries = useRef(new Map<MeterLandmarkEntry, VisibleLandmark>());
  const admitted = useRef(new Map<MeterLandmarkEntry, { far: boolean; hasFar: boolean }>());
  const requested = useRef(new Set<string>());
  const lastForecast = useRef(-1);
  const [streaming, setStreaming] = useState<LandmarkStream>();
  const streamInFlight = useRef<LandmarkStream | undefined>(undefined);
  const streamAfter = useRef(0);
  const finishedStream = useRef<LandmarkStream & { hasFar: boolean; compiled: boolean } | undefined>(undefined);
  const lookahead = useRef<MeterLandmarkEntry | undefined>(undefined);
  const motion = useRef<{ x: number; z: number; dx: number; dz: number; speed: number; at: number } | null>(null);
  const playerLocal = useMemo(() => new THREE.Vector3(), []);
  const travel = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => bridge?.onEvent((event) => {
    if (event.type !== "cityMove") return;
    const previous = motion.current;
    const at = performance.now();
    const dx = event.x - (previous?.x ?? event.x);
    const dz = event.y - (previous?.z ?? event.y);
    const distance = Math.hypot(dx, dz);
    const moved = previous && at - previous.at < 500 && distance > 0.05 && distance < 12;
    const yaw = event.vehicleYaw ?? 0;
    motion.current = {
      x: event.x, z: event.y, at,
      dx: moved ? dx / distance : Math.sin(yaw),
      dz: moved ? dz / distance : Math.cos(yaw),
      speed: event.riding ? (event.speed ?? 0) : 0,
    };
  }), [bridge]);

  const onModelReady = useCallback((entry: MeterLandmarkEntry, hasFar: boolean, compiled = false) => {
    if (streamInFlight.current?.entry === entry) {
      // Refresh range using the current camera before admitting the compiled model.
      finishedStream.current = { ...streamInFlight.current, hasFar, compiled };
      lastCamera.x = Infinity;
    }
  }, [lastCamera]);

  useFrame(({ camera }, delta) => {
    const group = groupRef.current;
    if (!group) return;
    group.worldToLocal(camera.getWorldPosition(cameraLocal));
    const overview = cameraLocal.y > LANDMARK_OVERVIEW_Y;
    const wasOverview = lastCamera.y > LANDMARK_OVERVIEW_Y;
    if (
      lastCamera.distanceToSquared(cameraLocal) >= 8 ** 2 ||
      overview !== wasOverview
    ) {
      lastCamera.copy(cameraLocal);
      // Leave a distant band even on low quality where the mount radius is 120 m.
      const detailRange = Math.min(LANDMARK_SHADOW_R, mountRange - LANDMARK_HYSTERESIS);
      nearby.current = glbEntries.flatMap((entry) => {
        const dx = entry.position[0] - cameraLocal.x;
        const dz = entry.position[2] - cameraLocal.z;
        const distanceSq = dx * dx + dz * dz;
        const limit =
          mountRange +
          (nearbyEntries.current.has(entry) ? LANDMARK_HYSTERESIS : 0);
        if (!overview && distanceSq > limit * limit) return [];
        const shadow =
          !overview &&
          shadowRange > 0 &&
          distanceSq <= shadowRange * shadowRange;
        const atStreetEntrance =
          !!entry.streetEntrance && distanceSq <= STREET_ENTRANCE_LOAD_R ** 2;
        const far = overview || landmarkIsFar(distanceSq, detailRange, nearbyEntries.current.get(entry)?.far === false);
        return [{ entry, shadow, far, atStreetEntrance }];
      });
      nearbyEntries.current = new Map(
        nearby.current.map((item) => [item.entry, item]),
      );
      const current = nearby.current;
      setVisibleGlbs((previous) =>
        previous.length === current.length &&
        previous.every(
          ({ entry, shadow, far, atStreetEntrance }, i) =>
            far === current[i]!.far &&
            entry === current[i]!.entry && shadow === current[i]!.shadow &&
            atStreetEntrance === current[i]!.atStreetEntrance,
        )
          ? previous
          : current,
      );
    }

    if (finishedStream.current) {
      const { entry, far, hasFar, compiled } = finishedStream.current;
      if (lookahead.current === entry) {
        const [x, , z] = entry.position;
        performance.mark("hanoi-landmark-prewarm", {
          detail: { name: entry.name, distance: Math.hypot(x - cameraLocal.x, z - cameraLocal.z), range: mountRange, compiled },
        });
        lookahead.current = undefined;
      }
      admitted.current.set(entry, { far, hasFar });
      finishedStream.current = undefined;
      streamInFlight.current = undefined;
      streamAfter.current = performance.now() + STREAM_COOLDOWN_MS * (delta > SLOW_FRAME_SECONDS ? 2 : 1);
      setStreaming(undefined);
    }

    const now = performance.now();
    const drive = motion.current;
    const forecast = streamEnabled && drive && now - drive.at < 500 && drive.speed > LANDMARK_LOOKAHEAD_SPEED && !overview ? drive : null;
    const prefetch = forecast && lastForecast.current !== forecast.at;
    if (streamEnabled) streamAfter.current ||= now + FIRST_STREAM_DELAY_MS;
    const busy = streamInFlight.current || (streamEnabled && (
      now < streamAfter.current ||
      (delta > SLOW_FRAME_SECONDS && now < streamAfter.current + MAX_STREAM_DEFERRAL_MS)
    ));
    if (busy && !prefetch) return;
    const candidates: { url: string; score: number }[] = [];
    camera
      .getWorldDirection(cameraForward)
      .transformDirection(inverseWorld.copy(group.matrixWorld).invert());
    if (forecast) {
      playerLocal.set(forecast.x, 0, forecast.z).applyMatrix4(inverseWorld);
      travel.set(forecast.dx, 0, forecast.dz).transformDirection(inverseWorld);
    }
    let next: MeterLandmarkEntry | undefined;
    let bestScore = Infinity;
    for (const entry of glbEntries) {
      const range = nearbyEntries.current.get(entry);
      const current = admitted.current.get(entry);
      if (current && (!current.hasFar || current.far === (range?.far ?? true))) continue;
      const dx = entry.position[0] - cameraLocal.x;
      const dz = entry.position[2] - cameraLocal.z;
      const ahead = dx * cameraForward.x + dz * cameraForward.z >= 0;
      const distanceSq = dx * dx + dz * dz;
      if (!streamEnabled && distanceSq > SPAWN_PREWARM_R ** 2) continue;
      const localScore = (range || !streamEnabled) ? distanceSq * (ahead ? 1 : 4) : Infinity;
      const predictedScore = forecast ? landmarkLookaheadScore(
        entry.position[0] - playerLocal.x, entry.position[2] - playerLocal.z,
        travel.x, travel.z, forecast.speed, mountRange,
      ) : Infinity;
      const score = range?.atStreetEntrance ? -1 : current ? distanceSq : Math.min(localScore, predictedScore);
      if (prefetch && !current && entry !== streamInFlight.current?.entry && Number.isFinite(predictedScore))
        candidates.push({ url: landmarkUrl(entry), score });
      if (score >= bestScore) continue;
      next = entry;
      bestScore = score;
    }
    if (prefetch) {
      lastForecast.current = forecast.at;
      preloadLandmarks(candidates, requested.current, (url) => useGLTF.preload(url, false, true, attachKtx2));
    }
    if (!busy && next) {
      const stream = { entry: next, far: nearbyEntries.current.get(next)?.far ?? true };
      streamInFlight.current = stream;
      if (!nearbyEntries.current.has(next) && !admitted.current.has(next)) lookahead.current = next;
      startTransition(() => setStreaming(stream));
    }
  });

  const items = useMemo(
    () => [
      ...(HANOI_MAP.landmarks ?? [])
        .filter((l) => LANDMARK_BUILDERS[l.id] && !GLB_LANDMARK_IDS.has(l.id))
        .map((l) => ({
          id: l.id,
          pos: [l.x, HANOI_SURFACE.ground, l.y] as [number, number, number],
          rotY: (l.angle * Math.PI) / 180,
          geometry: LANDMARK_BUILDERS[l.id]!(l.w, l.d),
        })),
      // Các công trình trọng điểm quanh vòng 360° Hồ Gươm (Đợt 1 + 2 + 3, bỏ qua mục đã có GLB)
      ...EXTRA_LANDMARKS.filter((l) => !GLB_LANDMARK_IDS.has(l.id)).map((l) => ({
        id: l.id,
        pos: [l.x, HANOI_SURFACE[l.surface], l.y] as [number, number, number],
        rotY: l.rotY,
        geometry: l.build(),
      })),
    ],
    [],
  );
  useDispose(items, (items) => items.forEach((i) => i.geometry.dispose()));
  const visibleByEntry = new Map(
    visibleGlbs.map((item) => [item.entry, item]),
  );
  return (
    <group ref={groupRef} name="hanoi-landmarks">
      {glbEntries.map((entry) => {
        const range = visibleByEntry.get(entry);
        const current = admitted.current.get(entry);
        const pending = streaming?.entry === entry ? streaming : undefined;
        if (!current && !pending) return null;
        // Giữ clone cũ tới khi bản mới sẵn sàng. Key giữ nguyên clone khi đổi vai trò.
        return (
          <Suspense key={`${entry.name}:${entry.position.join(",")}`} fallback={null}>
            {[current, pending].map((lod) => lod && (
              <LandmarkModel
                key={lod.far ? "far" : "near"}
                entry={entry}
                far={lod.far}
                shadow={range?.shadow ?? false}
                visible={!!range && lod === current}
                night={night}
                onReady={onModelReady}
              />
            ))}
          </Suspense>
        );
      })}
      {items.map(({ id, pos, rotY, geometry }) => (
        <mesh
          key={id}
          geometry={geometry}
          position={pos}
          rotation-y={rotY}
          castShadow
          receiveShadow
          userData={{ camBlock: true }}
        >
          <meshStandardMaterial vertexColors roughness={0.85} />
        </mesh>
      ))}
    </group>
  );
});
