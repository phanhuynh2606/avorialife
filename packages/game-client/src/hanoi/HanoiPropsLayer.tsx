// Đặt căn nhà đinh (nha-ong.ts) và đồ vật phố (street-props.ts) lên bản đồ Hoàn Kiếm.
// Mỗi phần lưới vẽ bằng 1 InstancedMesh; đồ nhỏ chỉ hiện trong PROP_DISTANCE quanh camera.
import { memo, useContext, useEffect, useState, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { HANOI_MAP, HANOI_SURFACE, SALON_LOT_ID, SIDEWALK_WIDTH, HANOI_OFFSET, planStreetLife, type HanoiPoint as Point } from "@avoria/game-config";
import { buildNhaOngGeometry, createFoliageMaterial, createNhaOngMaterial, NHA_ONG_SIZE, type NhaOngVariant } from "./nha-ong";
import { buildStreetProp, PROPS_ATLAS_URL, STONE_BENCH, type StreetPropId } from "./street-props";
import { buildSalonKiosk } from "./salon-kiosk";
import { extendBuildingBase } from "./geo-utils";
import { buildI2tGeometry, type I2tPart } from "./i2t-parts";
import { NHA_PHAP_VANG_PARTS } from "./nha-phap-vang.generated";
import { NHA_GO_XANH_PARTS } from "./nha-go-xanh.generated";
import { NHA_VANG_BAN_CONG_PARTS } from "./nha-vang-ban-cong.generated";
import { NHA_TRANG_SAN_THUONG_PARTS } from "./nha-trang-san-thuong.generated";
import { HanoiFlagMapContext } from "./street-flags";
import { useDispose } from "../hooks/use-dispose";
import { useDisposeMeshes } from "../hooks/use-dispose-meshes";
import { createInstanceSlots, markInstanceSlot } from "../hooks/use-nearby-instances";
import {
  CAFE_HALF,
  PROP_FEET,
  PROP_HEIGHT,
  isVignette,
  type SidewalkPlacement,
} from "./sidewalk-plan";
import { CITY_PROP_BOXES } from "./city-prop-placements";
import { planStreetBenches, type BenchObstacle } from "./hanoi-benches";
import { setPropBoxes, type PropBox } from "./prop-colliders";

// bộ nhà ống img2threejs theo docs/references/landmark-houses/08–11 (rộng 4 m, sâu 9 m)
const KIT_HOUSES = [NHA_PHAP_VANG_PARTS, NHA_GO_XANH_PARTS, NHA_VANG_BAN_CONG_PARTS, NHA_TRANG_SAN_THUONG_PARTS];

export function buildKitHouseGeometry(
  parts: readonly I2tPart[],
  overview: boolean,
) {
  // Tường và bệ cùng sâu 9 m. Đặt ba tường lên bệ để tránh hai mặt trùng nhau khi kéo dài chân nhà.
  const baseHeight = parts.find((part) => part.id === "plinth")!.m[5]!;
  const fitted = parts.map((part) => {
    if (!["back", "side_0", "side_1"].includes(part.id)) return part;
    const m = [...part.m];
    m[5] = m[5]! - baseHeight;
    m[13] = m[13]! + baseHeight / 2;
    return { ...part, m };
  });
  return buildI2tGeometry(fitted, undefined, overview);
}

/** Biển chữ từng mẫu trong khung nhà (m, gốc giữa chân mặt tiền): khớp khối "sign" của parts.py mỗi mẫu */
export const KIT_SIGNS = [
  { text: "TRÀ BI ĐAO", y: 4.41, z: 0.16, w: 2.9, h: 0.6 },
  { text: "PHỞ", y: 2.6, z: 0.14, w: 1.6, h: 0.5 },
  { text: "TẠP HÓA", y: 2.72, z: 0.99, w: 3.4, h: 0.28 },
  { text: "CÀ PHÊ", y: 2.6, z: 0.11, w: 3.3, h: 0.5 },
] as const;
export interface KitLot { kind: number; x: number; y: number; nx: number; ny: number; sx: number; sz: number }
import { facadeIsExposed, frontFrame, hasSimpleFacade, houseHash, indexFacadeNeighbors, isNhaOngLot, isOldQuarterSample } from "./hanoi-houses";
import { alleyFront } from "./facade-tube";

const PROP_DISTANCE = 90;
// nhà đinh: ngoài tầm này đã gần chìm trong sương (fog far 380 m)
const HOUSE_DISTANCE = 260;
const hash = (n: number) => ((Math.imul(n + 0x9e37, 2654435761) >>> 0) % 1000) / 1000;
const oldQuarter = (p: Point) => p.y < -330 || (p.x < -60 && p.y < -120);

const pose = (x: number, y: number, z: number, yaw: number, sx = 1, sz = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(sx, 1, sz));

type BenchSurroundings = {
  benches?: ReturnType<typeof planStreetBenches>;
  trees: readonly BenchObstacle[];
  sidewalk: SidewalkPlacement[];
};

/** Vị trí mọi món: nhà đinh theo lô, ghế đá quanh bờ hồ, đồ rong trên vỉa hè trước dãy nhà mặt phố. */
function planPropLots() {
  const nhaOng: Record<NhaOngVariant, THREE.Matrix4[]> = { "pho-co": [], "quan-pho": [], "tap-hoa": [], phap: [], "goi-dau": [] };
  const SHOP: NhaOngVariant[] = ["pho-co", "quan-pho", "tap-hoa"];
  let prev: NhaOngVariant | null = null;
  const salon: THREE.Matrix4[] = [];
  const kit: THREE.Matrix4[][] = KIT_HOUSES.map(() => []);
  let narrowNo = 0;
  const kitLots: KitLot[] = [];
  const alleyFronts: THREE.Matrix4[][] = [[], [], []];
  const neighborsAt = indexFacadeNeighbors(HANOI_MAP.buildings);
  const alleyNames = new Set(HANOI_MAP.roads.flatMap(({ kind, name }) =>
    name && (kind === "ngo" || kind === "ngach") ? [name] : []));
  const props: Record<StreetPropId, THREE.Matrix4[]> = { [STONE_BENCH]: [], "ganh-hang": [], "xe-dap-hoa": [], "xe-banh-mi": [] };
  const streetSpots: [number, number, number][] = [];
  const vendors: BenchObstacle[] = [];
  const streetProps: PropBox[] = [];
  for (const h of HANOI_MAP.buildings) {
    // nhà ẩn để mở ngõ (hidden3d): miệng ngõ để trống
    if (h.front === undefined || h.hidden3d) continue;
    const f = frontFrame(h);
    const mx = (f.a.x + f.b.x) / 2,
      my = (f.a.y + f.b.y) / 2;
    const yaw = Math.atan2(f.nx, f.ny);
    if (hasSimpleFacade(h, alleyNames)) {
      // Phần nhô chỉ bắt đầu từ ô văng trên đầu người, không thu hẹp ngõ đi bộ.
      if (h.glb || h.mappedFacade || h.minHeight || f.len < 2.5 || f.len > 8 || (h.height ?? 0) < 5.8) continue;
      const neighbors = neighborsAt(f.a, f.b, 0.8);
      if (!facadeIsExposed(h, h.front, neighbors, 0.8)) continue;
      const variant = Math.floor(houseHash(h, 82) * alleyFronts.length);
      alleyFronts[variant]!.push(pose(mx, 0, my, yaw, Math.min(1.42, (f.len - 0.16) / 4)));
      continue;
    }
    if (isNhaOngLot(h)) {
      // co giãn ngang/sâu theo lô, giữ nguyên chiều cao để tỉ lệ tầng không méo
      const depth = Math.max(...h.outline.map((p) => -((p.x - mx) * f.nx + (p.y - my) * f.ny)));
      // lô rộng ≥ 5,2 m dùng biệt thự Pháp; còn lại xoay vòng 3 mẫu, tránh 2 lô liền nhau cùng mẫu
      let v: NhaOngVariant = f.len >= 5.2 ? "phap" : SHOP[Math.floor(houseHash(h, 17) * 3)]!;
      if (v === prev && v !== "phap") v = SHOP[(SHOP.indexOf(v) + 1) % 3]!;
      // lô của Tiệm Gội Đầu (POI) luôn dựng mẫu tiệm gội; tầng trệt là kiosk img2threejs đặt cùng tư thế
      if (h.id === SALON_LOT_ID) v = "goi-dau";
      // 2/3 lô hẹp dựng bộ nhà ống img2threejs, xoay vòng 4 mẫu
      // chia theo thứ tự lô (houseHash các muối tương quan nhau: lô đã qua houseHash(h, 9) gần như không có muối 23 < 0,3)
      else if (v !== "phap" && narrowNo++ % 3 !== 0) {
        kitLots.push({ kind: narrowNo % KIT_HOUSES.length, x: mx, y: my, nx: f.nx, ny: f.ny, sx: f.len / 4, sz: Math.min(1.6, depth / 9) });
        kit[narrowNo % KIT_HOUSES.length]!.push(pose(mx, HANOI_SURFACE.sidewalk, my, yaw, f.len / 4, Math.min(1.6, depth / 9)));
        continue;
      }
      prev = v;
      const size = NHA_ONG_SIZE[v];
      const at = pose(mx, HANOI_SURFACE.sidewalk, my, yaw, f.len / size.width, Math.min(1.6, depth / size.depth));
      nhaOng[v].push(at);
      if (v === "goi-dau") salon.push(at);
      continue;
    }
    // ghế đá dọc vỉa hè trước ~12% nhà ở (không bán hàng), quay mặt ra phố
    if (!isOldQuarterSample(h) && h.style !== 5 && houseHash(h, 21) < 0.12) {
      const p = { x: mx + f.nx * 1.1, y: my + f.ny * 1.1 };
      streetSpots.push([p.x, p.y, yaw]);
    }
    // đồ rong chỉ trước nhà buôn bán, tránh lô đã có quán cóc (street-life.ts: hash(id) > 0.7)
    if (!isOldQuarterSample(h) || hash(h.id) > 0.7) continue;
    const r = houseHash(h, 13);
    const at = (out: number) => ({ x: mx + f.nx * out, y: my + f.ny * out });
    const id: keyof typeof STREET_PROP_KIND | null =
      r < 0.035 && oldQuarter(f.a) ? "xe-dap-hoa" : r >= 0.04 && r < 0.07 ? "ganh-hang" : r >= 0.08 && r < 0.11 ? "xe-banh-mi" : null;
    if (!id) continue;
    const p = at(id === "xe-dap-hoa" ? SIDEWALK_WIDTH - 0.55 : 1.7);
    props[id].push(pose(p.x, HANOI_SURFACE.sidewalk, p.y, yaw));
    vendors.push({ ...p, radius: 1.15 });
    // đồ rong dựng cùng model với món vỉa hè nên dùng đúng chân và chiều cao đó
    const kind = STREET_PROP_KIND[id];
    const { length, depth } = PROP_FEET[kind];
    streetProps.push({
      x: p.x + HANOI_OFFSET.x, z: p.y + HANOI_OFFSET.y, yaw, halfL: length / 2, halfD: depth / 2, height: PROP_HEIGHT[kind],
    });
  }
  return { nhaOng, props, salon, kit, kitLots, alleyFronts, streetSpots, vendors, streetProps };
}

/** Đồ rong trước nhà buôn: mỗi món dựng lại một model của đồ vỉa hè (sidewalk-plan). */
const STREET_PROP_KIND = { "ganh-hang": "vendor", "xe-dap-hoa": "bicycle", "xe-banh-mi": "cart" } as const;

let propLots: ReturnType<typeof planPropLots> | undefined;
const getPropLots = () => (propLots ??= planPropLots());

export function benchCandidates() {
  const { streetSpots, vendors } = getPropLots();
  return { streetSpots, vendors };
}

export function planHanoiProps(surroundings?: BenchSurroundings) {
  const { streetSpots, vendors, ...lots } = getPropLots();
  if (!surroundings) return { ...lots, seats: [] };
  const props = { ...lots.props, [STONE_BENCH]: [] as THREE.Matrix4[] };
  const benches = surroundings.benches ?? planStreetBenches({ streetSpots, vendors }, surroundings);
  for (const { id, position, rotationY } of benches) {
    props[id].push(pose(...position, rotationY));
  }
  // Lớp phố nằm trong group dời HANOI_OFFSET (city.tsx) nên đổi sang toạ độ thế giới của người chơi
  const seats = benches.map(({ position: [x, , z], rotationY }) => ({ x: x + HANOI_OFFSET.x, z: z + HANOI_OFFSET.y, yaw: rotationY }));
  return { ...lots, props, seats };
}

/** Chân mọi đồ phố dựng ở client (toạ độ thế giới): đồ vỉa hè chỉ tính món đang vẽ (`vignettes` = lampLights > 0), quán cóc, đồ rong và món đặt tay. */
export function streetPropBoxes(sidewalk: readonly SidewalkPlacement[], vignettes: boolean): PropBox[] {
  // Bàn và ghế nhựa quán cóc (HanoiStreetLife) luôn vẽ ở mọi mức đồ họa; thấp ~0,42–0,45 m nên nhảy/lộn qua được
  const { tables, stools } = planStreetLife(HANOI_SURFACE.sidewalk, HANOI_MAP);
  return [
    ...CITY_PROP_BOXES,
    ...getPropLots().streetProps,
    ...tables.map(({ x, z, yaw }): PropBox => ({
      x: x + HANOI_OFFSET.x,
      z: z + HANOI_OFFSET.y,
      yaw,
      halfL: CAFE_HALF.tables,
      halfD: CAFE_HALF.tables,
      height: 0.45,
    })),
    ...stools.map(({ x, z, yaw }): PropBox => ({
      x: x + HANOI_OFFSET.x,
      z: z + HANOI_OFFSET.y,
      yaw,
      halfL: CAFE_HALF.stools,
      halfD: CAFE_HALF.stools,
      height: 0.42,
    })),
    ...sidewalk
      .filter((p) => vignettes || !isVignette(p.kind))
      .map(({ x, z, yaw, length, depth, kind }) => ({
        x: x + HANOI_OFFSET.x, z: z + HANOI_OFFSET.y, yaw, halfL: length / 2, halfD: depth / 2, height: PROP_HEIGHT[kind],
      })),
  ];
}

interface Part {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  shadow?: boolean;
  camBlock?: boolean;
  ownsGeometry?: boolean;
}

export function createPropBatchUpdate(
  meshes: readonly THREE.InstancedMesh[],
  poses: readonly THREE.Matrix4[],
  maxDistance: number,
) {
  const rangeSquared = maxDistance ** 2;
  let changed = false;
  const update = createInstanceSlots(poses.length, (slot, source) => {
    for (const mesh of meshes) {
      mesh.setMatrixAt(slot, poses[source]!);
      markInstanceSlot(mesh.instanceMatrix, slot);
    }
    changed = true;
  });
  return (camera?: THREE.Vector3) => {
    changed = false;
    const shown = update((i) => {
      if (!camera) return true;
      const matrix = poses[i]!.elements;
      return (matrix[12]! - camera.x) ** 2 +
        (matrix[13]! - camera.y) ** 2 +
        (matrix[14]! - camera.z) ** 2 <= rangeSquared;
    });
    for (const mesh of meshes) {
      mesh.count = shown;
      mesh.visible = shown > 0;
      if (changed) mesh.instanceMatrix.needsUpdate = true;
      // The initial update includes every pose. Later camera culling only removes instances.
      if (!camera && shown) {
        mesh.computeBoundingBox();
        mesh.boundingSphere = mesh.boundingBox!.getBoundingSphere(new THREE.Sphere());
      }
    }
  };
}

/** Vẽ nhiều bản sao của 1 món, chỉ giữ các bản trong tầm camera. */
const Instances = memo(function Instances({ parts, poses, maxDistance }: { parts: Part[]; poses: THREE.Matrix4[]; maxDistance: number }) {
  const group = useRef<THREE.Group>(null);
  const cameraBlock = useMemo(() => ({ camBlock: true, camBlockPoses: poses }), [poses]);
  const cameraLocal = useMemo(() => new THREE.Vector3(), []);
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  useDisposeMeshes(() => refs.current);
  const update = useRef<ReturnType<typeof createPropBatchUpdate>>(undefined);
  const last = useRef(-1);
  useLayoutEffect(() => {
    update.current = createPropBatchUpdate(refs.current.filter((mesh) => mesh !== null), poses, maxDistance);
    update.current();
    last.current = -1;
  }, [parts, poses, maxDistance]);
  useFrame(({ camera, clock }) => {
    if (!group.current || clock.elapsedTime - last.current < 0.5) return;
    last.current = clock.elapsedTime;
    update.current?.(group.current.worldToLocal(camera.getWorldPosition(cameraLocal)));
  });
  if (!poses.length) return null;
  return (
    <group ref={group} name="props/nha-ong" userData={{ hanoiLayer: "props/nha-ong" }}>
      {parts.map((p, i) => !p.geometry.attributes.position?.count ? null : (
        <instancedMesh
          key={i}
          ref={(m) => void (refs.current[i] = m)}
          args={[p.geometry, p.material, poses.length]}
          userData={p.camBlock ? cameraBlock : undefined}
          // hình + vật liệu nhà ống lưu đệm dùng chung giữa các lần vào phố: không để R3F huỷ khi rời phố
          dispose={null}
          castShadow={p.shadow}
          receiveShadow
        />
      ))}
    </group>
  );
});

const glassMat = new THREE.MeshStandardMaterial({ color: "#dfeef2", transparent: true, opacity: 0.22, roughness: 0.05 });
const glowMat = new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#fffaf0", emissiveIntensity: 3 });
const propSolidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });

/** Lô dựng bộ nhà ống img2threejs, để HanoiSigns gắn chữ biển đúng chỗ */
export const hanoiKitLots = () => getPropLots().kitLots;

export function HanoiPropColliders({ sidewalk, vignettes }: Pick<BenchSurroundings, "sidewalk"> & { vignettes: boolean }) {
  // Đồ phố chỉ dựng ở client nên không có trong HANOI_WALK: đăng ký chân món đang vẽ để người và xe không đi xuyên
  useLayoutEffect(() => {
    setPropBoxes(streetPropBoxes(sidewalk, vignettes));
    return () => setPropBoxes([]);
  }, [sidewalk, vignettes]);
  return null;
}

type Batch = { poses: THREE.Matrix4[]; distance: number; build: () => Part[] };

function PropBatch({ batch }: { batch: Batch }) {
  const parts = useMemo(batch.build, [batch]);
  useDispose(parts, items => {
    for (const part of items) if (part.ownsGeometry) part.geometry.dispose();
  });
  return <Instances parts={parts} poses={batch.poses} maxDistance={batch.distance} />;
}

export const HanoiPropsLayer = memo(function HanoiPropsLayer({ plan, onBuilt }: { plan: ReturnType<typeof planHanoiProps>; onBuilt?: () => void }) {
  const overview = useContext(HanoiFlagMapContext)?.compactOverview ?? false;
  const solidMat = useMemo(createNhaOngMaterial, []);
  useDispose(solidMat, (mat) => mat.dispose());
  const batches = useMemo(() => {
    const result: Batch[] = [];
    if (!overview) plan.alleyFronts.forEach((poses, i) => {
      result.push({ poses, distance: 38, build: () => [
        { geometry: alleyFront(i), material: propSolidMat, ownsGeometry: true, shadow: true },
      ] });
    });
    for (const v of Object.keys(plan.nhaOng) as NhaOngVariant[]) {
      const poses = plan.nhaOng[v];
      if (!poses.length) continue;
      result.push({ poses, distance: HOUSE_DISTANCE, build: () => {
        const g = buildNhaOngGeometry(v, overview && v !== "goi-dau");
        const solid = extendBuildingBase(
          g.solid.clone(),
          HANOI_SURFACE.sidewalk,
        );
        const parts: Part[] = [
          { geometry: solid, material: solidMat, shadow: true, camBlock: true, ownsGeometry: true },
          { geometry: g.glass, material: glassMat },
          { geometry: g.glow, material: glowMat },
        ];
        if ((!overview || v === "goi-dau") && g.foliage.attributes.position)
          parts.push({
            geometry: g.foliage,
            material: createFoliageMaterial(),
            shadow: true,
          });
        return parts;
      } });
    }
    result.push({ poses: plan.salon, distance: HOUSE_DISTANCE, build: () => {
      const k = buildSalonKiosk();
      return [
        { geometry: k.solid, material: propSolidMat, shadow: true },
        { geometry: k.foliage, material: createFoliageMaterial() },
      ];
    } });
    KIT_HOUSES.forEach((parts, i) => {
      result.push({ poses: plan.kit[i]!, distance: HOUSE_DISTANCE, build: () => {
        const geometry = buildKitHouseGeometry(parts, overview);
        extendBuildingBase(geometry, HANOI_SURFACE.sidewalk);
        return [{ geometry, material: propSolidMat, shadow: true, camBlock: true, ownsGeometry: true }];
      } });
    });
    for (const id of Object.keys(plan.props) as StreetPropId[]) {
      if (overview && id !== STONE_BENCH) continue;
      result.push({ poses: plan.props[id], distance: PROP_DISTANCE, build: () => {
        const g = buildStreetProp(id);
        const parts: Part[] = [{ geometry: g.solid, material: propSolidMat, shadow: true }];
        if (g.cards.getAttribute("position").count) {
          parts.push({ geometry: g.cards, material: createFoliageMaterial(PROPS_ATLAS_URL) });
        }
        if (g.glass) parts.push({ geometry: g.glass, material: glassMat });
        return parts;
      } });
    }
    return result;
  }, [plan, overview, solidMat]);
  const [count, setCount] = useState(1);
  useEffect(() => {
    if (!onBuilt) return;
    if (count >= batches.length) {
      onBuilt();
      return;
    }
    const frame = requestAnimationFrame(() => setCount(count + 1));
    return () => cancelAnimationFrame(frame);
  }, [batches.length, count, onBuilt]);
  return batches.slice(0, onBuilt ? count : batches.length).map((batch, i) => (
    <PropBatch key={i} batch={batch} />
  ));
});
