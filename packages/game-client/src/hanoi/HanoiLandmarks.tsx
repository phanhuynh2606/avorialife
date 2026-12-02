import { HANOI_MODELS } from "@avoria/assets-manifest";
import {
  HANOI_MAP,
  HANOI_OFFSET,
  HANOI_PARK_LANDMARKS,
  HANOI_WELCOME_ARCH,
  HANOI_WELCOME_ARCHES,
  NAM_HUONG_POSE,
  HANOI_SURFACE,
  type HanoiConvenienceStoreDef,
  NPC_EXTERIORS,
  SERVICE_BUILDINGS,
  THAP_BUT,
  VAN_PHONG_PHUONG_LOT_ID,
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
import { usePlayerPos } from "../hooks/use-player-pos";
import type { GameBridge } from "../bridge";
import { landmarkLookaheadScore } from "./landmark-lookahead";
import { LANDMARK_BUILDERS, TRANG_TIEN_PLAZA } from "./landmarks";
import { EXTRA_LANDMARKS } from "./landmarks-extended";
import { createWelcomeBanner, WELCOME_BANNER_MATERIAL } from "./hanoi-welcome-banner";

type LandmarkName = keyof typeof HANOI_MODELS | `npc_${(typeof NPC_EXTERIORS)[number]["code"]}`;
const LANDMARK_MODELS: Readonly<Partial<Record<LandmarkName, string>>> = HANOI_MODELS;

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
  const resources = useMemo(() => {
    const banner = subtitle ? createWelcomeBanner(subtitle) : undefined;
    const clone = scene.clone(true);
    // Resolve transforms once instead of walking up the hierarchy for each mesh.
    clone.updateMatrixWorld(true);
    const meshList: THREE.Mesh[] = [];
    const shadowCasters = new Set<THREE.Mesh>();
    const size = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const list: { mat: THREE.MeshStandardMaterial; base: number }[] = [];
    const clonedMats = new Map<THREE.Material, THREE.Material>();
    clone.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.receiveShadow = true;
      meshList.push(o);
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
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
    return { model: clone, meshes: meshList, shadowCasters, emissives: list, banner };
  }, [scene, subtitle, scaleX]);
  const { model, meshes, shadowCasters, emissives } = resources;

  useDispose(resources, ({ banner, emissives }) => {
    banner?.dispose();
    emissives.forEach(({ mat }) => mat.dispose());
  });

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
      const originalCulling = meshes.map((mesh) => mesh.frustumCulled);
      let compiled = false;
      try {
        for (const mesh of meshes) mesh.frustumCulled = false;
        // The parent stays hidden while compileAsync traverses this model directly.
        await gl.compileAsync(model, camera, targetScene);
        compiled = true;
      } catch {
        // The WebGL2 fallback can compile on first use if precompilation fails.
      } finally {
        meshes.forEach((mesh, i) => { mesh.frustumCulled = originalCulling[i]!; });
        if (active) onReady(compiled);
      }
    };
    void prepare();
    return () => { active = false; };
  }, [get, meshes, model, onReady]);

  useEffect(() => {
    const boost = 1 + night * 2.2;
    for (const { mat, base } of emissives) mat.emissiveIntensity = base * boost;
  }, [emissives, night]);

  const render = (
    <group visible={visible}>
      <primitive
        name={`hanoi:${name}`}
        object={model}
        position={position}
        rotation-y={rotationY}
        scale-x={scaleX}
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
const LANDMARK_HYSTERESIS = 35;
export const LANDMARK_SHADOW_R = 120;
const LANDMARK_OVERVIEW_Y = 160;
const FIRST_STREAM_DELAY_MS = 500;
const STREAM_COOLDOWN_MS = 150;
const SLOW_FRAME_SECONDS = 0.025;
const MAX_STREAM_DEFERRAL_MS = 1000;

interface MeterLandmarkEntry {
  name: LandmarkName;
  position: [number, number, number];
  rotationY: number;
  scaleX?: number;
  subtitle?: string;
  walkIn?: HanoiConvenienceStoreDef;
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
  entry: MeterLandmarkEntry;
  shadow: boolean;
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

function LandmarkModel({
  entry,
  shadow,
  visible,
  night,
  onReady,
}: {
  entry: MeterLandmarkEntry;
  shadow: boolean;
  visible: boolean;
  night: number;
  onReady: (entry: MeterLandmarkEntry, compiled?: boolean) => void;
}) {
  const { scene } = useGLTF(LANDMARK_MODELS[entry.name] ?? `/models/city/${entry.name}.glb`, false, true, attachKtx2);
  const ready = useCallback((compiled?: boolean) => onReady(entry, compiled), [entry, onReady]);
  return (
    <MeterLandmarkGlb
      {...entry}
      scene={scene}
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
    // Văn phòng phường dùng mô hình cũ đặt theo tâm hộp bao lô OSM.
    const b = HANOI_MAP.buildings.find((h) => h.id === VAN_PHONG_PHUONG_LOT_ID);
    if (b?.front !== undefined) {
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
        name: "npc_van_phong_phuong",
        position: [fx + cu * ux + cv * nx, HANOI_SURFACE.ground, fy + cu * uy + cv * ny],
        rotationY: Math.atan2(nx, ny),
      });
    }
    // Các mẫu GLB có cùng gốc tâm đáy và trục +Z như khung va chạm.
    for (const exterior of NPC_EXTERIORS) {
      const frame = serviceBuildingFrame(exterior);
      const center = frame.at(0, exterior.d / 2);
      out.push({
        name: `npc_${exterior.code}`,
        position: [center.x, HANOI_SURFACE[exterior.base], center.y],
        rotationY: frame.yaw,
        walkIn: exterior.walkIn,
      });
    }
    for (const [code, name] of [
      ["tra_da_ba_tu", "npc_tra_da_ba_tu"],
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
    return out;
  }, []);

  // Giới hạn landmark hiển thị và đổ bóng theo khoảng cách tới camera.
  const [visibleGlbs, setVisibleGlbs] = useState<VisibleLandmark[]>([]);
  const nearby = useRef<VisibleLandmark[]>([]);
  const nearbyEntries = useRef(new Set<MeterLandmarkEntry>());
  const admitted = useRef(new Set<MeterLandmarkEntry>());
  const [streaming, setStreaming] = useState<MeterLandmarkEntry>();
  const streamInFlight = useRef<MeterLandmarkEntry | undefined>(undefined);
  const streamAfter = useRef(0);
  const finishedStream = useRef<{ entry: MeterLandmarkEntry; compiled: boolean } | undefined>(undefined);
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

  const onModelReady = useCallback((entry: MeterLandmarkEntry, compiled = false) => {
    if (streamInFlight.current === entry) {
      // Refresh range using the current camera before admitting the compiled model.
      finishedStream.current = { entry, compiled };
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
        return [{ entry, shadow }];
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

    if (finishedStream.current) {
      const { entry, compiled } = finishedStream.current;
      if (lookahead.current === entry) {
        const [x, , z] = entry.position;
        performance.mark("hanoi-landmark-prewarm", {
          detail: { name: entry.name, distance: Math.hypot(x - cameraLocal.x, z - cameraLocal.z), range: mountRange, compiled },
        });
        lookahead.current = undefined;
      }
      admitted.current.add(entry);
      finishedStream.current = undefined;
      streamInFlight.current = undefined;
      streamAfter.current = performance.now() + STREAM_COOLDOWN_MS * (delta > SLOW_FRAME_SECONDS ? 2 : 1);
      setStreaming(undefined);
    }

    if (streamInFlight.current || !streamEnabled) return;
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
    const drive = motion.current;
    const forecast = drive && now - drive.at < 500 && drive.speed > 5 && !overview ? drive : null;
    if (forecast) {
      playerLocal.set(forecast.x, 0, forecast.z).applyMatrix4(inverseWorld);
      travel.set(forecast.dx, 0, forecast.dz).transformDirection(inverseWorld);
    }
    let next: MeterLandmarkEntry | undefined;
    let bestScore = Infinity;
    for (const entry of glbEntries) {
      if (admitted.current.has(entry)) continue;
      const dx = entry.position[0] - cameraLocal.x;
      const dz = entry.position[2] - cameraLocal.z;
      const ahead = dx * cameraForward.x + dz * cameraForward.z >= 0;
      const distanceSq = dx * dx + dz * dz;
      const localScore = nearbyEntries.current.has(entry) ? distanceSq * (ahead ? 1 : 4) : Infinity;
      const predictedScore = forecast ? landmarkLookaheadScore(
        entry.position[0] - playerLocal.x, entry.position[2] - playerLocal.z,
        travel.x, travel.z, forecast.speed, mountRange,
      ) : Infinity;
      const score = Math.min(localScore, predictedScore);
      if (score >= bestScore) continue;
      next = entry;
      bestScore = score;
    }
    if (next) {
      streamInFlight.current = next;
      if (!nearbyEntries.current.has(next)) lookahead.current = next;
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
        if (entry !== streaming && !admitted.current.has(entry)) return null;
        return (
          <Suspense key={`${entry.name}:${entry.position.join(",")}`} fallback={null}>
            <LandmarkModel
              entry={entry}
              shadow={shadow ?? false}
              visible={shadow !== undefined && admitted.current.has(entry)}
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
