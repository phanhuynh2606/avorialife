import { precompile, scheduleBackgroundCompile } from "../hooks/use-precompiled";
import { useFrame, useThree } from "@react-three/fiber";
import { useDispose } from "../hooks/use-dispose";
import { useCitySurfacePixels } from "../hooks/use-city-surface-pixels";
import { Character, SAMPLE_LOOKS } from "../character";
import { HanoiGateShops, WalkInConvenienceStore } from "./HanoiShops";
import { ServiceBuildings } from "./ServiceBuildings";
import { HanoiSkyline } from "./HanoiSkyline";
import { HanoiModels } from "./HanoiModels";
import { floweringBranch, TOWER_SCALE } from "./lake";
import { useNearbyInstances } from "../hooks/use-nearby-instances";
import { ALLEY_BENCHES } from "./city-prop-placements";
import { GameHall } from "./GameHall";
import { StreetTrees } from "../trees";
import type { buildCityDetailPlan } from "./city-detail-plan";
import { HanoiFlags, HanoiFlagMapContext } from "./street-flags";
import { SidewalkLife } from "./sidewalk-life";
import { useCityDetailPlan } from "../hooks/use-city-detail-plan";
import { schedulePreparation } from "../preparation-frame";
import { Children, memo, Suspense, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { HanoiStreetLife } from "./HanoiStreetLife";

import { setBenchSeats } from "./hanoi-benches";
import { HanoiPropColliders, HanoiPropsLayer, planHanoiProps } from "./HanoiPropsLayer";
import {
  HanoiLandmarks,
  LANDMARK_MOUNT_R,
  LANDMARK_SHADOW_R,
} from "./HanoiLandmarks";
import { WalkingGates } from "./WalkingGates";
import { HanoiSigns } from "./HanoiSigns";
import type { GameBridge } from "../bridge";
import { ChunkedMesh } from "./ChunkedMesh";
import * as THREE from "three/webgpu";
import {
  CONVENIENCE_STORES,
  COURT_DEPTH,
  COURT_PLANTERS,
  COURT_WIDTH,
  GATE_Z,
  HANOI_GATES,
  HANOI_FLOWER_BEDS,
  HANOI_MAP,
  JOB_CENTER, HANOI_SERVICES,
  SERVICE_BUILDINGS,
  HANOI_STALLS,
  HANOI_SURFACE,
  hanoiSurfaceAt,
  STALL_Z,
  TURTLE_TOWER,
  FUEL_STATIONS,
  stationRamp,
  stationSolidParts,
  STATION_DRIVEWAY_WIDTH,
  courtPoint,
  type HanoiGate,
} from "@avoria/game-config";

function buildDetails() {
  const parts: THREE.BufferGeometry[] = [];
  const matrix = new THREE.Matrix4();
  const add = (geometry: THREE.BufferGeometry, color: string) => {
    geometry.applyMatrix4(matrix);
    const tint = new THREE.Color(color);
    const colors = new Float32Array(geometry.attributes.position!.count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(geometry);
  };
  const box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    tilt = 0,
  ) =>
    add(new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z), color);

  for (const gate of HANOI_GATES) {
    matrix
      .makeRotationY(THREE.MathUtils.degToRad(gate.angle))
      .setPosition(gate.x, 0, gate.y);
    const floor = HANOI_SURFACE.court;
    box(0, floor / 2, 0, COURT_WIDTH, floor, COURT_DEPTH, "#c5b59c");
    for (const { x, z, width, depth } of COURT_PLANTERS) {
      box(x, floor + 0.18, z, width, 0.36, depth, "#9b8770");
      box(x, floor + 0.375, z, width - 0.17, 0.04, depth - 0.17, "#637e49");
      box(
        x,
        floor + 0.42,
        z - depth / 2 + 0.17,
        width - 0.08,
        0.1,
        0.31,
        "#7f6047",
      );
      for (const [dx, color] of [
        [-0.65, "#bb6959"],
        [0.58, "#d2a25d"],
      ] as const)
        add(
          new THREE.SphereGeometry(0.26, 7, 4)
            .scale(1, 0.71, 1)
            .translate(x + dx, floor + 0.52, z + 0.19),
          color,
        );
    }
    for (const x of [-2.08, 2.08]) {
      box(x, 1.63, GATE_Z, 0.54, 3.1, 0.65, "#ddc89d");
      box(x, 0.24, GATE_Z, 0.62, 0.32, 0.73, "#817769");
      box(x, 2.95, GATE_Z, 0.69, 0.22, 0.79, "#be9c67");
    }
    box(0, 3.12, GATE_Z, 4.78, 0.39, 0.76, "#d4b480");
    for (const side of [-1, 1]) {
      box(
        0,
        3.57,
        GATE_Z + side * 0.35,
        5.24,
        0.18,
        0.9,
        "#8c4333",
        side * 0.39,
      );
      for (let x = -2.42; x < 2.5; x += 0.23)
        box(
          x,
          3.66,
          GATE_Z + side * 0.35,
          0.065,
          0.085,
          0.86,
          "#a3543d",
          side * 0.39,
        );
      box(0, 2.65, GATE_Z + 0.29 * side, 1.74, 0.28, 0.065, "#52382b");
    }
    box(0, 4.02, GATE_Z, 3.44, 0.52, 0.14, "#722e28");

    const front = courtPoint(gate, 0, COURT_DEPTH / 2);
    const dx = gate.entrance.x - front.x;
    const dz = gate.entrance.y - front.y;
    matrix
      .makeRotationY(Math.atan2(dx, dz))
      .setPosition(front.x + dx / 2, 0, front.y + dz / 2);
    box(
      0,
      HANOI_SURFACE.entrance - 0.03,
      0,
      3.9,
      0.06,
      Math.hypot(dx, dz) + 0.3,
      "#b4a58c",
    );
    matrix
      .makeRotationY(THREE.MathUtils.degToRad(gate.angle))
      .setPosition(gate.x, 0, gate.y);
  }

  matrix.identity();
  // lô có công trình img2threejs / GLB riêng không dựng quầy gỗ hộp chung
  const NO_STALL = new Set<string>([JOB_CENTER, "cong_vien", "quang_truong", "van_phong_phuong", ...SERVICE_BUILDINGS.map((b) => b.code)]);
  for (const { code, x, y } of HANOI_SERVICES) {
    if (NO_STALL.has(code) || code in FUEL_STATIONS) continue;
    box(x, 0.08, y, 4.6, 0.04, 3.8, "#cbb27e");
    box(x, 0.5, y + 1.35, 2.8, 0.8, 0.65, "#8a5f3b");
    box(x, 2.38, y + 1.15, 3.6, 0.14, 1.3, "#b4593e", -0.2);
    for (const sx of [-1.55, 1.55]) box(x + sx, 1.2, y + 1.55, 0.08, 2.2, 0.08, "#586268");
  }

  // Cây xăng & trạm sạc: khu riêng trên lô xoay theo phố (trục z cục bộ = hướng ra phố)
  for (const lot of HANOI_MAP.lots ?? []) {
    const fuel = FUEL_STATIONS[lot.id];
    if (!fuel) continue;
    matrix.identity();
    const { from, to } = stationRamp(lot, hanoiSurfaceAt);
    const dx = to.x - from.x, dz = to.y - from.y;
    const length = Math.hypot(dx, dz);
    const ramp = new THREE.BoxGeometry(STATION_DRIVEWAY_WIDTH, 1, length);
    const corners = ramp.getAttribute("position");
    for (let i = 0; i < corners.count; i++) {
      const top = corners.getZ(i) < 0 ? HANOI_SURFACE.court : HANOI_SURFACE.road;
      corners.setY(i, corners.getY(i) > 0 ? top + 0.002 : HANOI_SURFACE.ground);
    }
    ramp.computeVertexNormals();
    add(ramp.rotateY(Math.atan2(dx, dz)).translate((from.x + to.x) / 2, 0, (from.y + to.y) / 2), "#b9b5aa");
    matrix.makeRotationY((lot.angle * Math.PI) / 180).setPosition(lot.x, 0, lot.y);
    const W = lot.w,
      D = lot.d,
      top = HANOI_SURFACE.court;
    box(0, top / 2, 0, W, top, D, "#b9b5aa");
    for (const { x, z, width, depth, height, bottom = 0, color } of stationSolidParts(lot))
      box(x, top + bottom + height / 2, z, width, height, depth, color);
    // vạch sơn sân + gờ lối vào
    for (const sx of [-W / 2 + 0.2, W / 2 - 0.2]) box(sx, top + 0.004, 0, 0.12, 0.01, D - 0.4, "#f2efe6");
    if (fuel === "petrol") {
      box(0, top + 5.3, -0.5, 10.4, 0.36, 7.4, "#f4f2ec");
      box(0, top + 5.05, -0.5, 10.5, 0.28, 7.5, "#c8342b");
      for (const ix of [-2.4, 2.4]) {
        for (const pz of [-1.4, 0.4]) {
          box(ix, top + 1.45, pz + 0.24, 0.5, 0.32, 0.03, "#16212a");
          box(ix + 0.4, top + 0.9, pz, 0.06, 0.7, 0.06, "#1c1c1c");
        }
      }
      // ki-ốt thu ngân cuối sân + biển giá ở mép phố
      box(-W / 2 + 2.3, top + 1.3, -D / 2 + 3.12, 2.6, 1.8, 0.05, "#7fb0c4");
      box(-W / 2 + 2.3, top + 3.1, -D / 2 + 1.7, 3.9, 0.2, 3.1, "#c8342b");
      box(W / 2 - 1, top + 3.9, D / 2 - 0.9, 1.3, 1.7, 0.18, "#c8342b");
      box(W / 2 - 1, top + 3.75, D / 2 - 0.8, 1.0, 1.0, 0.02, "#f4f1ea");
    } else {
      for (let k = -1; k <= 1; k++) {
        const bx = k * 3.2;
        box(bx, top + 0.006, -0.6, 2.8, 0.012, 5.2, "#3b8f5a");
        box(bx, top + 1.3, -D / 2 + 0.92, 0.36, 0.34, 0.03, "#18242c");
        box(bx, top + 1.74, -D / 2 + 0.7, 0.55, 0.08, 0.4, "#9ff0c0");
        box(bx + 0.3, top + 0.7, -D / 2 + 0.85, 0.05, 0.7, 0.05, "#1c1c1c");
      }
      // mái pin mặt trời nghiêng nhẹ về phía sau
      box(0, top + 3.7, -0.8, 11, 0.14, 6.2, "#27466b");
      box(0, top + 3.6, -0.8, 11.2, 0.08, 6.4, "#cfd5db");
      box(W / 2 - 0.9, top + 3.4, D / 2 - 0.8, 1.2, 1.2, 0.16, "#2e9c63");
      box(W / 2 - 0.9, top + 3.4, D / 2 - 0.7, 0.5, 0.8, 0.02, "#fff27a");
    }
  }
  matrix.identity();

  // Lát đoạn ngõ giữa hai mặt tiền hướng tuyến đi bộ.
  matrix.identity();
  for (const [x, z] of ALLEY_BENCHES) {
    box(x, 0.57, z, 0.49, 0.12, 1.8, "#75553b");
    for (const offset of [-0.65, 0.65])
      box(x, 0.34, z + offset, 0.39, 0.47, 0.11, "#625f55");
  }


  for (const { x, y, halfWidth: w, halfDepth: d } of HANOI_FLOWER_BEDS) {
    matrix.makeTranslation(x, 0, y);
    box(0, 0.18, 0, w * 2 - 0.12, 0.34, d * 2 - 0.12, "#985942");
    box(0, 0.37, 0, w * 2, 0.09, d * 2, "#d8bf93");
    box(0, 0.42, 0, w * 2 - 0.28, 0.06, d * 2 - 0.28, "#596e31");
    // Bụi thấp phủ kín bồn, hoa nhỏ rải theo góc vàng để không xếp thành hàng
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4, r = Math.sqrt((i + 0.5) / 12);
      add(new THREE.SphereGeometry(0.3, 5, 3).scale(1.3, 0.72, 1.15).rotateY(a).translate(Math.cos(a) * r * (w - 0.42), 0.5, Math.sin(a) * r * (d - 0.38)), i % 2 ? "#6b8a38" : "#4c692f");
    }
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4 + 0.7, r = Math.sqrt((i + 0.5) / 26);
      add(new THREE.SphereGeometry(0.075, 4, 2).scale(1, 0.6, 1).translate(Math.cos(a) * r * (w - 0.3), 0.7 + 0.05 * Math.sin(i * 3), Math.sin(a) * r * (d - 0.28)), ["#d9574a", "#f0b73c", "#f3e6cf"][(i + Math.abs(Math.round(x))) % 3]!);
    }
  }
  matrix.makeScale(TOWER_SCALE, 1, TOWER_SCALE).setPosition(TURTLE_TOWER.x, 0, TURTLE_TOWER.y);
  add(
    new THREE.CylinderGeometry(7.1, 7.7, 0.48, 20).translate(0, 0.09, 0),
    "#688252",
  );
  // Viền đá thấp phá đường tròn đều, giữ nguyên mặt gò dưới chân tháp.
  for (let i = 0; i < 36; i++) {
    const angle = i * Math.PI / 18;
    const h = 0.28 + 0.12 * Math.sin(i * 4);
    add(
      new THREE.BoxGeometry(1.22, h, 0.43).translate(0, h / 2 - 0.05, 7.45).rotateY(angle),
      i % 3 ? "#766e58" : "#595c45",
    );
    if (i % 3 === 0)
      add(
        new THREE.SphereGeometry(1, 6, 4).scale(0.93, h, 0.64).translate(0, 0.31, 6.58).rotateY(angle),
        i % 2 ? "#647d31" : "#455f2e",
      );
  }

  const merged = mergeGeometries(parts);
  // Trộn hình có index với không index thì three trả null và cả lớp chi tiết phố biến mất không báo lỗi.
  if (!merged) throw new Error("Không gộp được chi tiết phố");
  parts.forEach((part) => part.dispose());
  return merged;
}

function Sign({
  name,
  width,
  z,
  y,
  back,
}: {
  name: string;
  width: number;
  y: number;
  z: number;
  back?: number;
}) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 2048;
    canvas.height = 320;
    const context = canvas.getContext("2d")!;
    context.scale(4, 4);
    context.fillStyle = back !== undefined && width > 3 ? "#722e28" : "#47372a";
    context.fillRect(0, 0, 512, 80);
    context.strokeStyle = "#e2c882";
    context.lineWidth = 3;
    context.strokeRect(5, 5, 502, 70);
    context.fillStyle = "#fff0be";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = "bold 44px Arial";
    context.fillText(name, 256, 42, 478);
    const result = new THREE.CanvasTexture(canvas);
    result.colorSpace = THREE.SRGBColorSpace;
    result.anisotropy = 8;
    result.generateMipmaps = true;
    return result;
  }, [name, back, width]);
  useDispose(texture, (t) => t.dispose());
  return (back === undefined ? [z] : [z, back]).map((depth, index) => (
    <mesh
      key={depth}
      position={[0, y, depth]}
      rotation-y={index === 0 ? 0 : Math.PI}
    >
      <planeGeometry args={[width, width * 0.155]} />
      <meshBasicMaterial map={texture} />
    </mesh>
  ));
}

function FallingLeaves({ groups }: { groups: ReturnType<typeof buildCityDetailPlan>["treeGroups"] }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const trees = useMemo(() => groups.flatMap(({ instances }) => instances), [groups]);
  const origin = useMemo(() => new THREE.Vector3(), []);
  const leaf = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ camera, clock }) => {
    const batch = mesh.current;
    if (!batch) return;
    batch.worldToLocal(origin.copy(camera.position));
    let count = 0;
    const time = clock.elapsedTime;
    for (let i = 0; i < trees.length && count < 24; i++) {
      const { position: [x, y, z], scale } = trees[i]!;
      const d2 = (origin.x - x) ** 2 + (origin.z - z) ** 2;
      if (d2 >= 18 ** 2) continue;
      for (let j = 0; j < 3; j++) {
        const seed = i * 1.618 + j * 2.1;
        const phase = (time / (5 + j) + seed) % 1;
        const angle = seed + time * 1.6;
        leaf.position.set(x + Math.cos(seed) * 1.4 + Math.sin(angle) * 0.55,
          y + 0.1 + (1 - phase) * 4 * scale, z + Math.sin(seed) * 1.6 + Math.cos(angle) * 0.4);
        leaf.rotation.set(angle, seed, Math.sin(angle * 2));
        const size = Math.min(1, phase * 8, (1 - phase) * 8, (324 - d2) / 140);
        leaf.scale.set(size, size * 0.5, size);
        leaf.updateMatrix();
        batch.setMatrixAt(count++, leaf.matrix);
      }
    }
    batch.count = count;
    if (count) batch.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, 24]} frustumCulled={false}>
      <circleGeometry args={[0.09, 4]} />
      <meshStandardMaterial color="#bc983d" side={THREE.DoubleSide} />
    </instancedMesh>
  );
}

function NearbyStreetTrees({ groups, onReady }: { groups: ReturnType<typeof buildCityDetailPlan>["treeGroups"]; onReady: () => void }) {
  const branches = useMemo(() => {
    const roots = groups.flatMap(({ kind, instances }) => kind === "locvung" ? instances : []);
    const mesh = new THREE.InstancedMesh(floweringBranch(), new THREE.MeshStandardMaterial({ vertexColors: true }), roots.length);
    const matrix = new THREE.Matrix4();
    roots.forEach(({ position: [x, y, z], rotationY, scale }, i) =>
      mesh.setMatrixAt(i, matrix.makeRotationY(rotationY).scale(new THREE.Vector3(scale, scale, scale)).setPosition(x, y, z)));
    return [mesh];
  }, [groups]);
  useNearbyInstances(branches, 75);
  useDispose(branches, list => list.forEach(mesh => {
    mesh.geometry.dispose();
    mesh.material.dispose();
    mesh.dispose();
  }));
  useEffect(onReady, [onReady]);
  return (
    <group name="trees" userData={{ hanoiLayer: "trees" }}>
        <primitive object={branches[0]!} dispose={null} />
      {groups.map(({ kind, instances }, i) =>
          instances.length > 0 && <StreetTrees key={i} kind={kind} instances={instances} maxDistance={130} occludeCanopy />,
      )}
    </group>
  );
}

export const HanoiDetails = memo(function HanoiDetails({
  fallingLeaves = false,
  bridge,
  nearbyGate,
  night = 0,
  lampLights,
  landmarkRange = LANDMARK_MOUNT_R,
  landmarkShadow = LANDMARK_SHADOW_R,
  deferDetails,
  streamLandmarks,
  onReady,
}: {
  bridge?: GameBridge;
  fallingLeaves?: boolean;
  lampLights?: number;
  landmarkRange?: number;
  landmarkShadow?: number;
  deferDetails?: boolean;
  streamLandmarks?: boolean;
  onReady?: () => void;
  nearbyGate?: HanoiGate["id"];
  /** 0 = ngày, 1 = đêm: đèn đường, đèn lồng, biển sáng dần */
  night?: number;
}) {
  const geometry = useMemo(buildDetails, []);
  const map = useContext(HanoiFlagMapContext);
  const [deferred] = useState(deferDetails);
  const details = useCityDetailPlan(map, deferred);
  // Register bench seats and vehicle collision before the deferred meshes appear.
  const props = useMemo(() => details && planHanoiProps({
    trees: details.benchObstacles,
    sidewalk: details.sidewalk,
    benches: details.benches,
  }), [details]);
  useLayoutEffect(() => {
    if (!props) return;
    setBenchSeats(props.seats);
    return () => setBenchSeats([]);
  }, [props]);
  useDispose(geometry, (g) => g?.dispose());
  const surfacesReady = useCitySurfacePixels();
  const [mounted, setMounted] = useState(false);
  const [treesReady, setTreesReady] = useState(false);
  const [signsReady, setSignsReady] = useState(false);
  useEffect(() => {
    if (mounted && treesReady && signsReady) onReady?.();
  }, [mounted, treesReady, signsReady, onReady]);
  const onMounted = useMemo(() => () => setMounted(true), []);
  const onTreesReady = useMemo(() => () => setTreesReady(true), []);
  const onSignsReady = useMemo(() => () => setSignsReady(true), []);
  const [propsBuilt, setPropsBuilt] = useState(false);
  const onPropsBuilt = useMemo(() => () => setPropsBuilt(true), []);
  const [nextLayer, setNextLayer] = useState(0);
  const advance = useMemo(() => () => setNextLayer(index => index + 1), []);
  function layer(index: number, child: ReactNode, built = true) {
    if (!deferred) return child;
    return (
      <DeferredLayer built={built} active={!!streamLandmarks && index <= nextLayer} onReady={advance}>
        {child}
      </DeferredLayer>
    );
  }
  if (!surfacesReady || !details || !props) return null;
  return (
    <DetailsMount onReady={onMounted}>
      <ChunkedMesh name="details" geometry={geometry}>
        <meshStandardMaterial vertexColors roughness={0.92} />
      </ChunkedMesh>
      <group name="shops" userData={{ hanoiLayer: "shops" }}>
      {CONVENIENCE_STORES.map((store) => (
        <WalkInConvenienceStore
          key={store.id}
          store={store}
          floorY={HANOI_SURFACE.footway}
          sign={store.variant === "circle-2f" && (
            <Sign
              name={store.name}
              width={5.2}
              y={3}
              z={store.depth / 2 + 0.27}
            />
          )}
        />
      ))}
      </group>
      {layer(0, <group name="street life" userData={{ hanoiLayer: "street life" }}>
        <HanoiStreetLife night={night} lampLights={lampLights} />
      </group>)}
      <>
        <HanoiPropColliders sidewalk={details.sidewalk} vignettes={lampLights !== 0} />
        {layer(1, <HanoiPropsLayer plan={props} onBuilt={deferred ? onPropsBuilt : undefined} />, propsBuilt)}
      </>
      {layer(2, <HanoiLandmarks
        bridge={bridge}
        night={night}
        mountRange={landmarkRange}
        shadowRange={landmarkShadow}
        streamEnabled={streamLandmarks}
      />)}
      <ServiceBuildings />
      <GameHall />
      <WalkingGates night={night} bridge={bridge} />
      <HanoiSigns districtSigns={details.districtSigns} night={night} hideNamHuongPlaque onReady={onSignsReady} />
      {layer(3, <HanoiFlags prepared={details.flags} night={night > 0.5} lowDetail={lampLights === 0 || map.compactOverview} />)}
      {layer(4, <SidewalkLife placements={details.sidewalk} showVignettes={lampLights !== 0} />)}
      <Suspense fallback={null}>
        {fallingLeaves && <FallingLeaves groups={details.treeGroups} />}
        <NearbyStreetTrees groups={details.treeGroups} onReady={onTreesReady} />
        <StreetTrees kind="hedge" instances={details.medianShrubs} maxDistance={90} />
      </Suspense>
      {layer(5, <HanoiSkyline data={details.skyline} night={night} groups={details.treeGroups} />)}
      {layer(6, <HanoiModels night={night} />)}
      {HANOI_GATES.map((gate) => (
        <group
          key={gate.id}
          position={[gate.x, 0, gate.y]}
          rotation-y={THREE.MathUtils.degToRad(gate.angle)}
        >
          <Sign
            name={gate.name.toLocaleUpperCase("vi")}
            width={3.42}
            y={4.02}
            z={GATE_Z + 0.075}
            back={GATE_Z - 0.075}
          />
          <Sign
            name="Về Vườn"
            width={1.72}
            y={2.65}
            z={GATE_Z + 0.328}
            back={GATE_Z - 0.328}
          />
          <HanoiGateShops
            stalls={HANOI_STALLS}
            floorY={HANOI_SURFACE.court}
            stallZ={STALL_Z}
          />
          {HANOI_STALLS.map((stall, vendor) => (
            <group key={stall.name} position-x={stall.x}>
              <Sign
                name={stall.name}
                width={2.02}
                y={HANOI_SURFACE.court + 2.45}
                z={STALL_Z + 0.96}
              />
              {nearbyGate === gate.id && (
                <group position={[0, HANOI_SURFACE.court + 0.13, STALL_Z + 1.85]}>
                  <Character {...SAMPLE_LOOKS[vendor + 1]!} action="idle" />
                </group>
              )}
            </group>
          ))}
        </group>
      ))}
    </DetailsMount>
  );
});

/** Separate factories so planning, text atlases and props don't share one task. */
function DetailsMount({ children, onReady }: { children: ReactNode; onReady: () => void }) {
  const parts = Children.toArray(children);
  const [count, setCount] = useState(1);
  useEffect(() => {
    if (count >= parts.length) {
      onReady();
      return;
    }
    return schedulePreparation(() => setCount(document.hidden ? parts.length : count + 1));
  }, [count, parts.length, onReady]);
  return parts.slice(0, count);
}

function DeferredLayer({ active, children, onReady, built }: {
  built: boolean;
  active: boolean;
  children: ReactNode;
  onReady: () => void;
}) {
  const get = useThree(state => state.get);
  const group = useRef<THREE.Group>(null);
  const [mounted, setMounted] = useState(false);
  const [ready, setReady] = useState(false);
  const frames = useRef(0);
  useFrame(() => {
    if (active && !mounted && ++frames.current === 4) setMounted(true);
  });
  useEffect(() => {
    if (!mounted || !built || !group.current) return;
    let cancelled = false;
    const { gl, camera, scene } = get();
    const layer = group.current;
    const compile = async () => {
      if (cancelled) return;
      // Three sorts by geometry, even when the instance batch already has bounds.
      layer.traverse(mesh => {
        if (!(mesh instanceof THREE.InstancedMesh)) return;
        const geometry = mesh.geometry;
        if (!geometry.boundingSphere && geometry.boundingBox)
          geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
      });
      await precompile(gl, layer, camera, scene, undefined, false);
      if (cancelled) return;
      setReady(true);
      onReady();
    };
    scheduleBackgroundCompile(compile);
    return () => { cancelled = true; };
  }, [get, mounted, built, onReady]);
  return mounted ? <group ref={group} visible={ready}>{children}</group> : null;
}
