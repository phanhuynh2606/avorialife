// Ruộng thật (task 18): vẽ cây trồng trên từng ô theo trạng thái server (setFarm) — giai đoạn lớn tính từ
// plantedAt → harvestDueAt theo giờ server; khô (chưa tưới) / sâu / cỏ / héo hiện thẳng trên ô.
// Cả ruộng gộp theo vật liệu thành vài lần vẽ, chỉ dựng lại khi chữ ký giai đoạn các ô đổi (vài giây/lần).
// Bấm ô (hoặc đứng gần bấm E) → openPlot; bấm biển MUA → buyPlot.
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF, useTexture } from "@react-three/drei";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import type { FarmPlotView, GameBridge } from "./bridge";
import { FARM } from "./farm";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { E, makeKit, v } from "./kit";
import { usePlayerPos } from "./player";

const COLORS = {
  leaf: "#5fa83a",
  leafDark: "#3f7f2a",
  leafPale: "#9cc95a",
  stem: "#7a9a3a",
  wither: "#8a6a3a",
  orange: "#e8762a",
  red: "#d8352a",
  yellow: "#f2c84a",
  gold: "#e3b737",
  white: "#f2ece0",
  brown: "#8a5a34",
  purple: "#9a5a8a",
  melon: "#3f7f3a",
  pumpkin: "#e98a2a",
  pink: "#e86a8a",
  aloe: "#7fae7a",
  cane: "#a8b85a",
  wet: "#3e2a1a",
  bug: "#2a1a14",
  weed: "#7fae3a",
  sprout: "#8fd04a",
  ridge: "#7a5232", // luống đất cày
  hole: "#3a2414", // lỗ gieo
  seed: "#e8d6a0",
  dry: "#b8946a", // đất khô bạc màu
  crack: "#6e4e30",
  dead: "#7a7266", // đất cây héo: xám chết
  puddle: "#4a5a66",
  fert: "#f4f1ea",
  caterpillar: "#7fbf3a",
  grub: "#2a1a14",
} as const;
type P = keyof typeof COLORS;

type Kind = "root" | "bush" | "tall" | "vine" | "rosette";
// hình dáng theo loại cây: kiểu thân + màu quả/củ (phần thò lên mặt đất khi chín)
const LOOK: Record<string, { kind: Kind; fruit: P; leaf?: P }> = {
  wheat: { kind: "tall", fruit: "gold", leaf: "leafPale" },
  carrot: { kind: "root", fruit: "orange" },
  corn: { kind: "tall", fruit: "yellow" },
  tomato: { kind: "bush", fruit: "red" },
  strawberry: { kind: "bush", fruit: "red", leaf: "leafDark" },
  potato: { kind: "root", fruit: "brown", leaf: "leafDark" },
  watermelon: { kind: "vine", fruit: "melon" },
  peanut: { kind: "root", fruit: "brown", leaf: "leafPale" },
  sunflower: { kind: "tall", fruit: "yellow" },
  onion: { kind: "root", fruit: "purple", leaf: "leafPale" },
  aloe: { kind: "rosette", fruit: "aloe", leaf: "aloe" },
  pumpkin: { kind: "vine", fruit: "pumpkin" },
  chili: { kind: "bush", fruit: "red", leaf: "leafDark" },
  sugarcane: { kind: "tall", fruit: "cane", leaf: "cane" },
  rose: { kind: "bush", fruit: "pink", leaf: "leafDark" },
};
const SOIL_TOP = 0.14;
const SCALE = 1.8; // ô 1,6 m chỉ 1 cây: phóng to cho cân ô

/** Giai đoạn 0 hạt · 1 mầm · 2 đang lớn · 3 chín · 4 héo (-1 trống). */
function stageOf(p: FarmPlotView, now: number) {
  if (p.status === "EMPTY" || !p.cropKey) return -1;
  if (p.status === "WITHERED") return 4;
  if (p.status === "READY") return 3;
  const t0 = p.plantedAt ? Date.parse(p.plantedAt) : now,
    t1 = p.harvestDueAt ? Date.parse(p.harvestDueAt) : now;
  const k = t1 > t0 ? (now - t0) / (t1 - t0) : 1;
  return k < 0.15 ? 0 : k < 0.5 ? 1 : 2;
}

// Một vật liệu chung cho cả ruộng: phần mới xuất hiện (đất ướt, cỏ, sâu) không bắt card đồ họa dựng thêm bộ vẽ → không khựng
const CROP_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });

// ── Mô hình Cozy Farm (asset Fab, apps/web/public/vendor/cozyfarm, không commit): ô đất khô/ướt + các giai đoạn cà chua
const COZY_URL = "/vendor/cozyfarm/";
const COZY = {
  seed: "Crops/Tomato/Tomato_S1_Seed",
  sprout: "Crops/Tomato/Tomato_S2_Sprout",
  young: "Crops/Tomato/Tomato_S3_Young",
  growing: "Crops/Tomato/Tomato_S4_Growing",
  harvest: "Crops/Tomato/Tomato_S6_Harvest",
  withered: "Crops/Tomato/Tomato_Withered",
} as const;
type CozyKey = keyof typeof COZY;
// Mặt đất từng ô: texture cắt + nắn phẳng từ bảng mẫu 13 trạng thái (.img2threejs/soil_states_reference.png)
const SOIL_TEX = { tilled: "tilled", dry: "dry", wet: "wet", dead: "dead" } as const;
type SoilKind = keyof typeof SOIL_TEX;
/** Héo = đất xám nứt · đã tưới = sẫm có vũng nước · đang lớn chưa tưới = khô nứt mảng · còn lại = đất cày 3 luống. */
function soilKind(p: FarmPlotView, s: number): SoilKind {
  if (s === 4) return "dead";
  if (p.hasWater) return "wet";
  if (s >= 0 && s < 3 && p.status === "GROWING") return "dry";
  return "tilled";
}
const SOIL_GEO = new THREE.PlaneGeometry(1.44, 1.44).rotateX(-Math.PI / 2);
function SoilLayer({ plots, stages }: { plots: FarmPlotView[]; stages: number[] }) {
  const tex = useTexture(Object.values(SOIL_TEX).map((n) => `/textures/soil/${n}.webp`));
  const mats = useMemo(
    () =>
      tex.map((t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 });
      }),
    [tex],
  );
  const groups = useMemo(() => {
    const g = new Map<SoilKind, THREE.Matrix4[]>();
    plots.forEach((p, i) => {
      const c = FARM.plots[p.plotIndex];
      if (!c) return;
      const k = soilKind(p, stages[i]!);
      // dán sát mặt khối đất đắp (nâng 4 mm, khỏi chớp); xoay 90° theo ô cho các ô cạnh nhau không giống hệt
      const m = new THREE.Matrix4().compose(new THREE.Vector3(c[0], SOIL_TOP + 0.004, c[1]), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, k === "tilled" ? 0 : (p.plotIndex % 4) * (Math.PI / 2), 0)), new THREE.Vector3(1, 1, 1));
      (g.get(k) ?? g.set(k, []).get(k)!).push(m);
    });
    return [...g];
  }, [plots, stages]);
  const keys = Object.keys(SOIL_TEX) as SoilKind[];
  return (
    <>
      {groups.map(([k, ms]) => (
        <instancedMesh
          key={`${k}${ms.length}`}
          args={[SOIL_GEO, mats[keys.indexOf(k)]!, ms.length]}
          receiveShadow
          ref={(im) => {
            if (!im) return;
            ms.forEach((m, j) => im.setMatrixAt(j, m));
            im.instanceMatrix.needsUpdate = true;
          }}
        />
      ))}
    </>
  );
}
const isTomato = (p: FarmPlotView) => (p.cropKey ?? "").endsWith("tomato");
/** Giai đoạn nào dùng mô hình cà chua: hạt/mầm/héo cho mọi loại; đang lớn + chín riêng cà chua (loại khác chờ dựng theo ảnh mẫu). */
function cozyModel(p: FarmPlotView, s: number): CozyKey | null {
  if (s === 0) return "seed";
  if (s === 1) return "sprout";
  if (s === 2) return isTomato(p) ? "growing" : "young";
  if (s === 3) return isTomato(p) ? "harvest" : null;
  if (s === 4) return "withered";
  return null;
}
const cozyPlant = (p: FarmPlotView, s: number) => s > 0 && cozyModel(p, s) !== null;

function CozyLayer({ plots, stages }: { plots: FarmPlotView[]; stages: number[] }) {
  const gltfs = useGLTF(Object.values(COZY).map((n) => `${COZY_URL}${n}.glb`));
  const parts = useMemo(() => {
    const keys = Object.keys(COZY) as CozyKey[];
    const mesh = (k: CozyKey) => gltfs[keys.indexOf(k)]!.scene.getObjectByProperty("isMesh", true) as THREE.Mesh;
    const at = new Map<CozyKey, THREE.Matrix4[]>();
    const push = (k: CozyKey, m: THREE.Matrix4) => (at.get(k) ?? at.set(k, []).get(k)!).push(m);
    plots.forEach((p, i) => {
      const c = FARM.plots[p.plotIndex];
      if (!c) return;
      const s = stages[i]!;
      // ô đất 1 × 1 m, gốc ở mặt trên: phóng 1,4 lần phủ kín lòng ô, đặt ngay mặt đất đắp (héo thì lớp đất chết phủ lên)
      const k = cozyModel(p, s);
      if (k) {
        // xoay ngẫu nhiên cố định theo số ô cho đỡ đều; cây lớn hơi thu nhỏ cho vừa ô 1,6 m
        const yaw = ((p.plotIndex * 2.39996) % (Math.PI * 2)) - Math.PI;
        const sc = k === "seed" || k === "sprout" || k === "young" ? 1.6 : 0.9;
        push(k, new THREE.Matrix4().compose(new THREE.Vector3(c[0], SOIL_TOP + 0.004, c[1]), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(sc, sc, sc)));
      }
    });
    return [...at].map(([k, ms]) => {
      const m = mesh(k);
      const mat = m.material as THREE.Material;
      mat.side = THREE.DoubleSide; // lá mỏng 1 mặt (README: bật vẽ 2 mặt cho lá)
      return { k, geo: m.geometry, mat, ms };
    });
  }, [gltfs, plots, stages]);
  return (
    <>
      {parts.map(({ k, geo, mat, ms }) => (
        <instancedMesh
          key={`${k}${ms.length}`}
          args={[geo, mat, ms.length]}
          castShadow
          receiveShadow
          ref={(im) => {
            if (!im) return;
            ms.forEach((m, j) => im.setMatrixAt(j, m));
            im.instanceMatrix.needsUpdate = true;
          }}
        />
      ))}
    </>
  );
}
for (const n of Object.values(COZY)) useGLTF.preload(`${COZY_URL}${n}.glb`);

function build(plots: FarmPlotView[], stages: number[]) {
  // Mỗi ô một bộ dựng có hạt ngẫu nhiên riêng theo số ô: đổi 1 ô không làm lá/cỏ/màu các ô khác xê dịch
  const all = new Map<P, THREE.BufferGeometry[]>();
  plots.forEach((p, i) => {
    const kit = makeKit(COLORS, 97 + p.plotIndex * 131);
    plot(kit, p, stages[i]!);
    for (const [part, g] of kit.finish()) (all.get(part) ?? all.set(part, []).get(part)!).push(g);
  });
  return [...all].map(([part, gs]) => [part, gs.length === 1 ? gs[0]! : mergeGeometries(gs)!] as const);
}

function plot({ add, box, rod, rnd }: ReturnType<typeof makeKit<P>>, p: FarmPlotView, s: number) {
  const ball = (p: P, r: number, x: number, y: number, z: number, sy = 1) => add(p, new THREE.SphereGeometry(r, 7, 5).scale(1, sy, 1), [x, y, z], E(0, 0, 0), 0.08);
  const leafBlade = (p: P, x: number, z: number, h: number, yaw: number, lean: number) =>
    add(p, new THREE.ConeGeometry(0.035, h, 4).translate(0, h / 2, 0), [x, SOIL_TOP, z], new THREE.Euler(lean, yaw, 0, "YXZ"), 0.1);
  const leafPad = (p: P, x: number, y: number, z: number, r: number, yaw: number) =>
    add(p, new THREE.SphereGeometry(r, 7, 4).scale(1, 0.3, 0.6).translate(r * 0.8, 0, 0), [x, y, z], E(0, yaw, 0.25), 0.1);

  const at = FARM.plots[p.plotIndex];
  if (!at) return;
  const [cx, cz] = at;
  // ── Đã bón: hạt phân trắng rải khắp ô
  if (p.fertilized) for (let k = 0; k < 26; k++) add("fert", box(0.025, 0.02, 0.025), [cx + rnd() * 1.3, SOIL_TOP + 0.01, cz + rnd() * 1.3], E(0, rnd() * 3, 0), 0.05);
  // ── Cỏ dại: bụi cao viền quanh mép ô (khác hẳn lá cây trồng ở giữa)
  if (p.hasWeed)
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 + rnd() * 0.3;
      const wx = cx + Math.cos(a) * 0.58,
        wz = cz + Math.sin(a) * 0.58;
      for (let j = 0; j < 5; j++) leafBlade("weed", wx + rnd() * 0.08, wz + rnd() * 0.08, 0.3 + Math.abs(rnd()) * 0.2, rnd() * 6, 0.35);
    }
  // cây do mô hình Cozy Farm vẽ (CozyLayer): chỉ thêm sâu bò quanh gốc rồi thôi
  if (s <= 0 || cozyPlant(p, s)) {
    if (p.hasBug && s > 0 && s < 4)
      for (let k = 0; k < 2; k++) {
        const a = k * Math.PI + rnd();
        for (let j = 0; j < 4; j++) ball("caterpillar", 0.03, cx + Math.cos(a) * 0.22 + Math.cos(a + 1.6) * j * 0.045, SOIL_TOP + 0.28, cz + Math.sin(a) * 0.22 + Math.sin(a + 1.6) * j * 0.045, 0.85);
      }
    return;
  }

  const look = LOOK[(p.cropKey ?? "").replace(/^seed_/, "")] ?? { kind: "bush" as Kind, fruit: "red" as P };
  const leaf: P = s === 4 ? "wither" : look.leaf ?? "leaf";
  const g = [0.25, 0.45, 0.8, 1, 0.8][s]! * SCALE; // độ lớn theo giai đoạn
  const x = cx,
    z = cz;
  if (s === 1) {
    // mầm: cuống ngắn + 2 lá mầm xanh non xoè (giống nhau mọi loại, như mầm thật)
    rod("sprout", v(x, SOIL_TOP, z), v(x, SOIL_TOP + 0.12, z), 0.012);
    for (const yaw of [0, Math.PI]) leafPad("sprout", x, SOIL_TOP + 0.12, z, 0.07, yaw + rnd() * 0.3);
  } else {
    const lean = s === 4 ? 1.25 : 0.35; // héo: lá gục sát đất
    switch (look.kind) {
      case "root":
        for (let k = 0; k < 6; k++) leafBlade(leaf, x, z, 0.35 * g, (k / 6) * Math.PI * 2 + rnd(), lean);
        if (s === 3) ball(look.fruit, 0.07 * g, x, SOIL_TOP + 0.03, z, 0.8); // vai củ nhô lên mặt đất khi chín
        break;
      case "bush":
        ball(leaf, 0.16 * g, x, SOIL_TOP + (s === 4 ? 0.06 : 0.14) * g, z, s === 4 ? 0.4 : 0.8);
        for (let k = 0; k < 4; k++) leafPad(leaf, x, SOIL_TOP + 0.1 * g, z, 0.1 * g, (k / 4) * Math.PI * 2 + rnd());
        if (s === 3) for (let k = 0; k < 5; k++) ball(look.fruit, 0.05 * SCALE, x + Math.cos(k * 1.3) * 0.14 * SCALE, SOIL_TOP + (0.12 + (k % 2) * 0.09) * SCALE, z + Math.sin(k * 1.3) * 0.14 * SCALE);
        break;
      case "tall": {
        const h = (s === 4 ? 0.45 : 0.9) * g;
        rod(leaf, v(x, SOIL_TOP, z), v(x + (s === 4 ? 0.3 : rnd() * 0.06), SOIL_TOP + h, z + rnd() * 0.06), 0.02 * SCALE);
        for (let k = 0; k < 3; k++) leafBlade(leaf, x, z, h * 0.6, k * 2.1 + rnd(), s === 4 ? 1.2 : 0.6);
        if (s === 3) {
          if ((p.cropKey ?? "").includes("sunflower")) {
            add("brown", new THREE.CylinderGeometry(0.08 * SCALE, 0.08 * SCALE, 0.03, 10), [x, SOIL_TOP + h, z + 0.03], E(1.2, 0, 0), 0.05);
            add("yellow", new THREE.TorusGeometry(0.1 * SCALE, 0.035 * SCALE, 4, 12), [x, SOIL_TOP + h, z + 0.03], E(1.2, 0, 0), 0.05);
          } else ball(look.fruit, 0.05 * SCALE, x + 0.04 * SCALE, SOIL_TOP + h * 0.75, z, 2.2); // bắp ngô / bông lúa / ngọn mía
        }
        break;
      }
      case "vine":
        for (let k = 0; k < 5; k++) leafPad(leaf, x, SOIL_TOP + 0.04, z, 0.14 * g, (k / 5) * Math.PI * 2 + rnd());
        if (s === 3) ball(look.fruit, 0.17 * g, x, SOIL_TOP + 0.08 * g, z, 0.85);
        break;
      case "rosette":
        for (let k = 0; k < 8; k++) leafBlade(leaf, x, z, 0.32 * g, (k / 8) * Math.PI * 2, s === 4 ? 1.2 : 0.55 + (k % 2) * 0.3);
        break;
    }
  }
  // ── Sâu: 2 con sâu xanh đốt tròn đầu sẫm bò trên lá
  if (p.hasBug && s < 4)
    for (let k = 0; k < 2; k++) {
      const a = k * Math.PI + rnd(),
        r = 0.12 * g + 0.05;
      const bx = x + Math.cos(a) * r,
        bz = z + Math.sin(a) * r,
        by = SOIL_TOP + Math.max(0.06, 0.14 * g);
      for (let j = 0; j < 4; j++) ball("caterpillar", 0.028, bx + Math.cos(a + 1.6) * j * 0.04, by, bz + Math.sin(a + 1.6) * j * 0.04, 0.85);
      ball("grub", 0.03, bx - Math.cos(a + 1.6) * 0.04, by + 0.01, bz - Math.sin(a + 1.6) * 0.04);
    }
}

// ── Bong bóng việc cần làm nổi trên ô (như game nông trại): đứng xa vẫn biết ô nào cần gì; nhiều việc thì hiện việc gấp nhất
type Need = "ready" | "dead" | "bug" | "weed" | "dry";
const NEED_ICON: Record<Need, [string, string]> = {
  ready: ["🧺", "#5fa83a"],
  dead: ["💀", "#8a6a48"],
  bug: ["🐛", "#d8762a"],
  weed: ["🌿", "#d8762a"],
  dry: ["💧", "#3f8fd8"],
};
function needOf(p: FarmPlotView, s: number): Need | null {
  if (s === 3) return "ready";
  if (s === 4) return "dead";
  if (s < 0) return null;
  if (p.hasBug) return "bug";
  if (p.hasWeed) return "weed";
  if (!p.hasWater && p.status === "GROWING") return "dry";
  return null;
}
const bubbleTex = new Map<Need, THREE.CanvasTexture>();
function bubbleMaterial(n: Need) {
  let t = bubbleTex.get(n);
  if (!t) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    // bong bóng tròn nền kem viền màu theo việc, đuôi nhọn chỉ xuống ô
    g.fillStyle = NEED_ICON[n][1];
    g.beginPath();
    g.moveTo(50, 100);
    g.lineTo(64, 124);
    g.lineTo(78, 100);
    g.fill();
    g.beginPath();
    g.arc(64, 56, 50, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#fff8e6";
    g.beginPath();
    g.arc(64, 56, 42, 0, Math.PI * 2);
    g.fill();
    g.font = "52px 'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(NEED_ICON[n][0], 64, 60);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    bubbleTex.set(n, t);
  }
  return t;
}
function Bubbles({ plots, stages }: { plots: FarmPlotView[]; stages: number[] }) {
  const group = useRef<THREE.Group>(null);
  // nhún lên xuống lệch pha theo ô, bong bóng "Chín" nhún mạnh hơn cho nổi bật
  useFrame(({ clock }) => {
    group.current?.children.forEach((o, i) => {
      const ready = o.userData.need === "ready";
      o.position.y = o.userData.y + Math.sin(clock.elapsedTime * (ready ? 4 : 2.2) + i) * (ready ? 0.08 : 0.04);
    });
  });
  return (
    <group ref={group}>
      {plots.map((p, i) => {
        const n = needOf(p, stages[i]!);
        const at = FARM.plots[p.plotIndex];
        if (!n || !at) return null;
        const y = 1.35;
        return (
          <sprite key={p.plotIndex} position={[at[0], y, at[1]]} scale={[0.55, 0.55, 1]} userData={{ y, need: n }} renderOrder={5}>
            <spriteMaterial map={bubbleMaterial(n)} transparent depthWrite={false} />
          </sprite>
        );
      })}
    </group>
  );
}

export function FarmCrops({ bridge, plots, unlocked, clock }: { bridge: GameBridge; plots: FarmPlotView[]; unlocked: number; clock: () => number }) {
  // tính lại giai đoạn mỗi 5 giây; chỉ dựng hình khi chữ ký đổi
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 5000);
    return () => clearInterval(id);
  }, []);
  const now = clock();
  const stages = plots.map((p) => stageOf(p, now));
  const sig = plots.map((p, i) => `${p.plotIndex}:${p.cropKey}:${stages[i]}:${+p.hasWater}${+p.hasBug}${+p.hasWeed}`).join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ dựng lại khi chữ ký đổi
  const geos = useMemo(() => build(plots, stages), [sig]);
  useEffect(() => () => geos.forEach(([, g]) => g.dispose()), [geos]);
  void tick;

  const playerPos = usePlayerPos();
  const { camera, gl } = useThree();
  // điểm cao 0,9 m trên tâm ô chiếu ra màn hình → bảng nổi đặt cạnh ô
  const screenOf = (i: number): [number, number] => {
    const [x, z] = FARM.plots[i]!;
    const p = new THREE.Vector3(x, 0.9, z).project(camera);
    const r = gl.domElement.getBoundingClientRect();
    return [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height];
  };
  const openPlot = (i: number) => bridge.emit({ type: "openPlot", plotIndex: i, at: screenOf(i) });
  const openPlotRef = useRef(openPlot);
  openPlotRef.current = openPlot;
  const unlockedRef = useRef(unlocked);
  unlockedRef.current = unlocked;
  // E: mở ô đất gần nhất trong 1,3 m (NPC ở ngoài ngõ nên không tranh phím với bảng NPC)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (e.code !== "KeyE" || e.repeat || (el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable))) return;
      let best = -1,
        bd = 1.3;
      FARM.plots.slice(0, unlockedRef.current).forEach(([x, z], i) => {
        const d = Math.max(Math.abs(playerPos.x - x), Math.abs(playerPos.z - z)) - 0.8;
        if (d < bd) [best, bd] = [i, d];
      });
      if (best >= 0) openPlotRef.current(best);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [bridge, playerPos]);

  const hit = (i: number) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation(); // không để mặt đất nhận cú bấm (đi tới chỗ bấm)
    document.body.style.cursor = "";
    if (i < unlocked) openPlot(i);
    else bridge.emit({ type: "buyPlot", plotIndex: i });
  };
  const over = () => (document.body.style.cursor = "pointer");
  const out = () => (document.body.style.cursor = "");
  return (
    <>
      {geos.map(([p, g]) => (
        <mesh key={p} geometry={g} material={CROP_MAT} castShadow={p !== "wet" && p !== "weed"} receiveShadow>
        </mesh>
      ))}
      <Suspense fallback={null}>
        <SoilLayer plots={plots} stages={stages} />
        <CozyLayer plots={plots} stages={stages} />
      </Suspense>
      <Bubbles plots={plots} stages={stages} />
      {/* vùng bấm vô hình phủ mỗi ô đã mở + ô kế tiếp (biển MUA) */}
      {FARM.plots.slice(0, Math.min(unlocked + 1, FARM.plots.length)).map(([x, z], i) => (
        <mesh key={i} position={[x, 0.3, z]} onClick={hit(i)} onPointerOver={over} onPointerOut={out}>
          <boxGeometry args={[1.6, 0.6, 1.6]} />
          <meshBasicMaterial visible={false} />
        </mesh>
      ))}
    </>
  );
}
