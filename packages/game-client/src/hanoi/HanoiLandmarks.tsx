import { HANOI_MODELS } from "@avoria/assets-manifest";
import {
  HANOI_MAP,
  HANOI_PARK_LANDMARKS,
  HANOI_WELCOME_ARCH,
  HANOI_WELCOME_ARCHES,
  NAM_HUONG_POSE,
  HANOI_SURFACE,
  CHO_TROI_LOT_ID,
  NHA_VAN_HOA_LOT_ID,
  QUAN_AN_VAT_FRAME,
  SERVICE_BUILDINGS,
  THAP_BUT,
  TIEM_MAY_LOT_ID,
  VAN_PHONG_PHUONG_LOT_ID,
  serviceBuildingFrame,
} from "@avoria/game-config";
import { useGLTF } from "@react-three/drei";
import { attachKtx2 } from "../gltf-ktx2";
import { useFrame } from "@react-three/fiber";
import {
  memo,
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
import { LANDMARK_BUILDERS, TRANG_TIEN_PLAZA } from "./landmarks";
import { EXTRA_LANDMARKS } from "./landmarks-extended";
import { createWelcomeBanner, WELCOME_BANNER_MATERIAL } from "./hanoi-welcome-banner";

/** Tải công trình GLB dựng đúng tỉ lệ 1:1 theo mét (gốc tâm đáy, +Z mặt tiền), tăng nhẹ phát sáng khi đêm. */
const MeterLandmarkGlb = memo(function MeterLandmarkGlb({
  name,
  scene,
  position,
  rotationY,
  scaleX = 1,
  subtitle,
  night = 0,
  castShadow = true,
}: {
  name: keyof typeof HANOI_MODELS;
  scene: THREE.Object3D;
  position: [number, number, number];
  rotationY: number;
  scaleX?: number;
  subtitle?: string;
  night?: number;
  castShadow?: boolean;
}) {
  const resources = useMemo(() => {
    const banner = subtitle ? createWelcomeBanner(subtitle) : undefined;
    const clone = scene.clone(true);
    const meshList: THREE.Mesh[] = [];
    const list: { mat: THREE.MeshStandardMaterial; base: number }[] = [];
    const clonedMats = new Map<THREE.Material, THREE.Material>();
    clone.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = castShadow;
      o.receiveShadow = true;
      o.userData.camBlock = true;
      meshList.push(o);
      const src = o.material;
      if (src instanceof THREE.MeshStandardMaterial && src.emissiveIntensity > 0) {
        let copy = clonedMats.get(src) as THREE.MeshStandardMaterial | undefined;
        if (!copy) {
          copy = src.clone();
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
    return { model: clone, meshes: meshList, emissives: list, banner };
  }, [scene, subtitle]);
  const { model, meshes, emissives } = resources;

  useDispose(resources, ({ banner, emissives }) => {
    banner?.dispose();
    emissives.forEach(({ mat }) => mat.dispose());
  });

  useEffect(() => {
    for (const mesh of meshes) mesh.castShadow = castShadow;
  }, [meshes, castShadow]);

  useEffect(() => {
    const boost = 1 + night * 2.2;
    for (const { mat, base } of emissives) mat.emissiveIntensity = base * boost;
  }, [emissives, night]);

  return (
    <primitive
      name={`hanoi:${name}`}
      object={model}
      position={position}
      rotation-y={rotationY}
      scale-x={scaleX}
      dispose={null}
    />
  );
});

export const LANDMARK_MOUNT_R = 250;
const LANDMARK_HYSTERESIS = 35;
export const LANDMARK_SHADOW_R = 120;
const LANDMARK_OVERVIEW_Y = 160;
const STARTUP_RANGE = 80;
const FIRST_STREAM_DELAY_MS = 500;
const STREAM_COOLDOWN_MS = 150;
const SLOW_FRAME_SECONDS = 0.075;
const MAX_STREAM_DEFERRAL_MS = 1000;

interface MeterLandmarkEntry {
  name: keyof typeof HANOI_MODELS;
  position: [number, number, number];
  rotationY: number;
  scaleX?: number;
  subtitle?: string;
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
  night?: number;
  mountRange?: number;
  shadowRange?: number;
  streamEnabled?: boolean;
  onModelsReady?: () => void;
}

type VisibleLandmark = {
  entry: MeterLandmarkEntry;
  shadow: boolean;
  distanceSq: number;
};
type LandmarkName = MeterLandmarkEntry["name"];

function LandmarkModel({
  entry,
  shadow,
  night,
  onReady,
}: {
  entry: MeterLandmarkEntry;
  shadow: boolean | undefined;
  night: number;
  onReady: (name: LandmarkName) => void;
}) {
  const { scene } = useGLTF(HANOI_MODELS[entry.name], false, true, attachKtx2);
  useLayoutEffect(() => onReady(entry.name), [entry.name, onReady]);
  return shadow === undefined ? null : (
    <MeterLandmarkGlb
      {...entry}
      scene={scene}
      night={night}
      castShadow={shadow}
    />
  );
}

export const HanoiLandmarks = memo(function HanoiLandmarks({
  night = 0,
  mountRange = LANDMARK_MOUNT_R,
  shadowRange = LANDMARK_SHADOW_R,
  streamEnabled = true,
  onModelsReady,
}: HanoiLandmarksProps) {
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
      out.push({ name: id, position: [pose.x, HANOI_SURFACE[l.surface], pose.y], rotationY: pose.rotY });
    }
    // 4 nhà NPC / dịch vụ thay thế trực tiếp lô OSM mặt phố (tâm hộp bao theo trục mặt tiền)
    for (const [lotId, name] of [
      [TIEM_MAY_LOT_ID, "npc_tiem_may"],
      [CHO_TROI_LOT_ID, "npc_cho_troi"],
      [NHA_VAN_HOA_LOT_ID, "npc_nha_van_hoa"],
      [VAN_PHONG_PHUONG_LOT_ID, "npc_van_phong_phuong"],
    ] as const) {
      const b = HANOI_MAP.buildings.find((h) => h.id === lotId);
      if (!b || b.front === undefined) continue;
      const pts = b.outline;
      const n = pts.length - (pts[0]!.x === pts[pts.length - 1]!.x && pts[0]!.y === pts[pts.length - 1]!.y ? 1 : 0);
      const a = pts[b.front]!, c = pts[b.front + 1]!;
      const flen = Math.hypot(c.x - a.x, c.y - a.y) || 1;
      const ux = (c.x - a.x) / flen, uy = (c.y - a.y) / flen;
      const nx = (c.y - a.y) / flen, ny = -(c.x - a.x) / flen;
      const fx = (a.x + c.x) / 2, fy = (a.y + c.y) / 2;
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      for (let i = 0; i < n; i++) {
        const u = (pts[i]!.x - fx) * ux + (pts[i]!.y - fy) * uy;
        const v = (pts[i]!.x - fx) * nx + (pts[i]!.y - fy) * ny;
        if (u < minU) minU = u; if (u > maxU) maxU = u;
        if (v < minV) minV = v; if (v > maxV) maxV = v;
      }
      const cu = (minU + maxU) / 2, cv = (minV + maxV) / 2;
      out.push({
        name,
        position: [fx + cu * ux + cv * nx, HANOI_SURFACE.ground, fy + cu * uy + cv * ny],
        rotationY: Math.atan2(nx, ny),
      });
    }
    // 4 công trình dịch vụ dùng GLB PBR đồng bộ khung va chạm SERVICE_BUILDINGS
    for (const [code, name] of [
      ["tra_da_ba_tu", "npc_tra_da_ba_tu"],
      ["thu_y", "npc_thu_y"],
      ["khu_cau_ca", "npc_khu_cau_ca"],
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
    const diUtRad = (QUAN_AN_VAT_FRAME.deg * Math.PI) / 180;
    out.push({
      name: "npc_quan_an_vat",
      position: [QUAN_AN_VAT_FRAME.x, HANOI_SURFACE.ground, QUAN_AN_VAT_FRAME.y],
      rotationY: diUtRad,
    });
    return out;
  }, []);

  // Giới hạn landmark hiển thị và đổ bóng theo khoảng cách tới camera.
  const [visibleGlbs, setVisibleGlbs] = useState<VisibleLandmark[]>([]);
  const nearby = useRef<VisibleLandmark[]>([]);
  const nearbyEntries = useRef(new Set<MeterLandmarkEntry>());
  const startupPending = useRef<Set<LandmarkName> | null>(null);
  const admitted = useRef(new Set<LandmarkName>());
  const [startupReady, setStartupReady] = useState(false);
  const [streaming, setStreaming] = useState<MeterLandmarkEntry>();
  const streamInFlight = useRef<LandmarkName | undefined>(undefined);
  const streamAfter = useRef(0);

  const onModelReady = useCallback((name: LandmarkName) => {
    if (
      startupPending.current?.delete(name) &&
      startupPending.current.size === 0
    ) {
      setStartupReady(true);
    }
    if (streamInFlight.current === name) {
      admitted.current.add(name);
      streamInFlight.current = undefined;
      streamAfter.current = performance.now() + STREAM_COOLDOWN_MS;
      setStreaming(undefined);
    }
  }, []);
  useLayoutEffect(() => {
    if (startupReady) onModelsReady?.();
  }, [startupReady, onModelsReady]);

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
        return [{ entry, shadow, distanceSq }];
      });
      nearbyEntries.current = new Set(
        nearby.current.map(({ entry }) => entry),
      );
      const current = nearby.current;
      setVisibleGlbs((previous) =>
        previous.length === current.length &&
        previous.every(
          ({ entry, shadow }, i) =>
            entry === current[i]!.entry && shadow === current[i]!.shadow,
        )
          ? previous
          : current,
      );
    }

    if (!startupPending.current) {
      // Set the warm-up batch once so camera movement cannot extend it.
      const initial = nearby.current.filter(
        ({ distanceSq }) => distanceSq <= STARTUP_RANGE ** 2,
      );
      startupPending.current = new Set(initial.map(({ entry }) => entry.name));
      for (const { entry } of initial) admitted.current.add(entry.name);
      if (initial.length === 0) setStartupReady(true);
    }

    if (
      !streamEnabled ||
      !startupReady ||
      streamInFlight.current ||
      !nearby.current.some(({ entry }) => !admitted.current.has(entry.name))
    )
      return;
    const now = performance.now();
    streamAfter.current ||= now + FIRST_STREAM_DELAY_MS;
    if (
      now < streamAfter.current ||
      (delta > SLOW_FRAME_SECONDS &&
        now < streamAfter.current + MAX_STREAM_DEFERRAL_MS)
    )
      return;

    camera
      .getWorldDirection(cameraForward)
      .transformDirection(inverseWorld.copy(group.matrixWorld).invert());
    let next: MeterLandmarkEntry | undefined;
    let bestScore = Infinity;
    for (const { entry } of nearby.current) {
      if (admitted.current.has(entry.name)) continue;
      const dx = entry.position[0] - cameraLocal.x;
      const dz = entry.position[2] - cameraLocal.z;
      const ahead = dx * cameraForward.x + dz * cameraForward.z >= 0;
      const score = (dx * dx + dz * dz) * (ahead ? 1 : 4);
      if (score >= bestScore) continue;
      next = entry;
      bestScore = score;
    }
    if (next) {
      streamInFlight.current = next.name;
      startTransition(() => setStreaming(next));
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
  const visibleShadows = new Map(
    visibleGlbs.map(({ entry, shadow }) => [entry, shadow]),
  );
  return (
    <group ref={groupRef} name="hanoi-landmarks">
      {glbEntries.map((entry) => {
        const shadow = visibleShadows.get(entry);
        if (
          entry !== streaming &&
          (!admitted.current.has(entry.name) ||
            (shadow === undefined && !startupPending.current?.has(entry.name)))
        )
          return null;
        return (
          <Suspense key={`${entry.name}:${entry.position.join(",")}`} fallback={null}>
            <LandmarkModel
              entry={entry}
              shadow={shadow}
              night={night}
              onReady={onModelReady}
            />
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
