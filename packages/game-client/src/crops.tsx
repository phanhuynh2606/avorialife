// Ruộng thật (task 18): vẽ cây trồng trên từng ô theo trạng thái server (setFarm) — giai đoạn lớn tính từ
// plantedAt → harvestDueAt theo giờ server; khô (chưa tưới) / sâu / cỏ / héo hiện thẳng trên ô.
// Cả ruộng gộp theo vật liệu thành vài lần vẽ, chỉ dựng lại khi chữ ký giai đoạn các ô đổi (vài giây/lần).
// Bấm ô (hoặc đứng gần bấm E) → openPlot; bấm biển MUA → buyPlot.
import { useEffect, useMemo, useRef, useState } from "react";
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
const POS = [[0, 0]] as const; // mỗi ô 1 cây (thiết kế ruộng 28.x), đứng giữa ô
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

  {
    const at = FARM.plots[p.plotIndex];
    if (!at) return;
    const [cx, cz] = at;
    // đất đã tưới sẫm ướt; cỏ dại mọc ở góc; vẽ cả khi ô trống
    if (p.hasWater) add("wet", box(1.4, 0.01, 1.4), [cx, SOIL_TOP + 0.003, cz], E(0, 0, 0), 0.03);
    if (p.hasWeed)
      for (const [dx, dz] of [[-0.6, 0.6], [0.6, -0.55], [0.55, 0.6], [-0.55, -0.6]] as const)
        for (let k = 0; k < 4; k++) leafBlade("weed", cx + dx + rnd() * 0.12, cz + dz + rnd() * 0.12, 0.18 + rnd() * 0.08, rnd() * 6, 0.5);
    if (s < 0) return;
    const look = LOOK[(p.cropKey ?? "").replace(/^seed_/, "")] ?? { kind: "bush" as Kind, fruit: "red" as P };
    const leaf: P = s === 4 ? "wither" : look.leaf ?? "leaf";
    const g = [0.25, 0.45, 0.8, 1, 0.8][s]! * SCALE; // độ lớn theo giai đoạn
    for (const [ox, oz] of POS) {
      const x = cx + ox,
        z = cz + oz;
      if (s === 0) {
        // hạt vừa gieo: ụ đất nhỏ + 2 lá mầm
        ball("wet", 0.07 * SCALE, x, SOIL_TOP, z, 0.4);
        for (const yaw of [0, Math.PI]) leafPad("sprout", x, SOIL_TOP + 0.05 * SCALE, z, 0.04 * SCALE, yaw + rnd());
        continue;
      }
      const lean = s === 4 ? 1.1 : 0.35; // héo: lá rũ
      switch (look.kind) {
        case "root":
          for (let k = 0; k < 6; k++) leafBlade(leaf, x, z, 0.35 * g, (k / 6) * Math.PI * 2 + rnd(), lean);
          if (s >= 2) ball(look.fruit, 0.06 * g, x, SOIL_TOP + 0.02, z, 0.8); // vai củ nhô lên mặt đất
          break;
        case "bush":
          ball(leaf, 0.16 * g, x, SOIL_TOP + 0.14 * g, z, 0.8);
          for (let k = 0; k < 4; k++) leafPad(leaf, x, SOIL_TOP + 0.1 * g, z, 0.1 * g, (k / 4) * Math.PI * 2 + rnd());
          if (s === 3) for (let k = 0; k < 4; k++) ball(look.fruit, 0.045 * SCALE, x + Math.cos(k * 1.6) * 0.13 * SCALE, SOIL_TOP + (0.12 + (k % 2) * 0.08) * SCALE, z + Math.sin(k * 1.6) * 0.13 * SCALE);
          break;
        case "tall": {
          const h = 0.9 * g;
          rod(leaf, v(x, SOIL_TOP, z), v(x + rnd() * 0.06, SOIL_TOP + h, z + rnd() * 0.06), 0.02 * SCALE);
          for (let k = 0; k < 3; k++) leafBlade(leaf, x, z, h * 0.6, k * 2.1 + rnd(), 0.6);
          if (s === 3) {
            if (look.fruit === "yellow" && (p.cropKey ?? "").includes("sunflower")) {
              add("brown", new THREE.CylinderGeometry(0.08 * SCALE, 0.08 * SCALE, 0.03, 10), [x, SOIL_TOP + h, z + 0.03], E(1.2, 0, 0), 0.05);
              add("yellow", new THREE.TorusGeometry(0.1 * SCALE, 0.035 * SCALE, 4, 12), [x, SOIL_TOP + h, z + 0.03], E(1.2, 0, 0), 0.05);
            } else ball(look.fruit, 0.05 * SCALE, x + 0.04 * SCALE, SOIL_TOP + h * 0.75, z, 2.2); // bắp ngô / bông lúa / ngọn mía
          }
          break;
        }
        case "vine":
          for (let k = 0; k < 5; k++) leafPad(leaf, x, SOIL_TOP + 0.04, z, 0.14 * g, (k / 5) * Math.PI * 2 + rnd());
          if (s >= 2) ball(look.fruit, (s === 3 ? 0.17 : 0.09) * g, x, SOIL_TOP + 0.08 * g, z, 0.85);
          break;
        case "rosette":
          for (let k = 0; k < 8; k++) leafBlade(leaf, x, z, 0.32 * g, (k / 8) * Math.PI * 2, 0.55 + (k % 2) * 0.3);
          break;
      }
      // sâu: vài con bọ sẫm bò trên lá
      if (p.hasBug && s < 4) for (let k = 0; k < 2; k++) ball("bug", 0.03, x + rnd() * 0.3, SOIL_TOP + 0.12 * g + 0.04, z + rnd() * 0.3, 0.6);
    }
  }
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
