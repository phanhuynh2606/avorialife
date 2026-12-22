// Ruộng thật (task 18): vẽ cây trồng trên từng ô theo trạng thái server (setFarm) — giai đoạn lớn tính từ
// plantedAt → harvestDueAt theo giờ server; khô (chưa tưới) / sâu / cỏ / héo hiện thẳng trên ô.
// Cả ruộng gộp theo vật liệu thành vài lần vẽ, chỉ dựng lại khi chữ ký giai đoạn các ô đổi (vài giây/lần).
// Bấm ô (hoặc đứng gần bấm E) → openPlot; bấm biển MUA → buyPlot.
import { CROPS_CONFIG, SEASON, SEASONAL_CROPS } from "@avoria/game-config";
import { useDispose } from "./hooks/use-dispose";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF, useTexture } from "@react-three/drei";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { color, luminance, texture, vec4 } from "three/tsl";
import { CONTEXT_ACTION, type FarmPlotView, type GameBridge } from "./bridge";
import { FARM } from "./farm";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { E, makeKit, v } from "./kit";
import { usePlayerPos } from "./hooks/use-player-pos";
import { useContextInteraction } from "./hooks/use-context-interaction";
import { cropVisualStage } from "./crop-visual-stage";
import { setDynamicGroup } from "./dynamic-colliders";
import { FarmCountdown } from "./farm/FarmLabels";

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
  blossom: "#ffacc4",
  rice: "#b7ca59",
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
const SOIL_TOP = FARM.plotSoilTop;
const PS = FARM.plotSize;
const SCALE = 1.8 * (PS / 1.6); // 1 cây mỗi ô: cỡ cây theo cạnh ô (1,8 lần ở ô 1,6 m)

// Một vật liệu chung cho cả ruộng: phần mới xuất hiện (đất ướt, cỏ, sâu) không bắt card đồ họa dựng thêm bộ vẽ → không khựng
const CROP_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });

// Mặt đất từng ô: 1 mặt phẳng dán texture đất vẽ tay nhìn thẳng từ trên, không đổ sáng sẵn (.img2threejs/soil/tex_*.png)
type SoilKind = "tilled" | "wet" | "dry" | "dead";
const SOIL_KINDS: SoilKind[] = ["tilled", "wet", "dry", "dead"];
/** Viền đất bo góc, lượn nhẹ và tan vào nền cỏ thay vì cắt vuông theo texture. */
function soilEdgeMask() {
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size - 0.5;
      const v = (y + 0.5) / size - 0.5;
      const radius = 0.2;
      const qx = Math.abs(u) - (0.47 - radius);
      const qy = Math.abs(v) - (0.47 - radius);
      const roundedEdge = Math.hypot(Math.max(qx, 0), Math.max(qy, 0))
        + Math.min(Math.max(qx, qy), 0) - radius;
      const waviness = 0.026 * Math.sin(u * 23 + v * 9)
        * Math.cos(v * 19 - u * 7)
        + 0.012 * Math.sin(u * 71 + v * 53);
      const fade = THREE.MathUtils.smoothstep(roundedEdge + waviness, -0.045, 0.005);
      const value = Math.round((1 - fade) * 255);
      const i = (y * size + x) * 4;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
      pixels[i + 3] = 255;
    }
  }
  const mask = new THREE.DataTexture(pixels, size, size);
  mask.magFilter = mask.minFilter = THREE.LinearFilter;
  mask.needsUpdate = true;
  return mask;
}
/** Héo = đất chết nứt mảng · đất ẩm = nâu sẫm · đang lớn mà khô = nứt chân chim · còn lại = đất tơi. */
function soilKind(p: FarmPlotView, s: number): SoilKind {
  if (s === 4) return "dead";
  if (p.hasWater) return "wet";
  // hasWater từ server = đất đang ẩm (gieo xong ẩm sẵn, khô lại giữa chừng)
  if (s >= 0 && s < 3 && p.status === "GROWING") return "dry";
  return "tilled";
}
// Đất chỉ gồ nhẹ vài mm, tách khỏi nền để không chớp nhưng không che chân nhân vật.
// Xoay 90° theo ô cho đỡ lặp.
const TILE_LIFT = 0.003;
const FURROW_TILT = 0.75; // độ nghiêng sườn luống khi tính sáng
const SOIL_GEO = (() => {
  const a = PS + 0.12,
    g = new THREE.PlaneGeometry(a, a, 28, 28).rotateX(-Math.PI / 2),
    pos = g.attributes.position!;
  const bump = (x: number, z: number) => Math.sin(x * 23 + Math.sin(z * 17) * 1.7) * Math.cos(z * 19 + Math.sin(x * 13)) * 0.5 + 0.5;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const e = Math.max(Math.abs(x), Math.abs(z)) / (a / 2); // 0 giữa → 1 mép
    const dome = 1 - e ** 3;
    pos.setY(i, -0.002 + 0.006 * dome + bump(x, z) * 0.002 * dome);
  }
  // Luống cày chỉ nằm ở pháp tuyến (4 rãnh dọc): ăn sáng như đất gồ mà mặt vẫn phẳng, không che chân
  const normal = new THREE.Vector3(), normals = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const edge = 1 - (Math.max(Math.abs(x), Math.abs(z)) / (a / 2)) ** 6;
    // sườn luống dốc ra ngoài ở bốn mép: nhìn như vồng đất vun
    const slope = (t: number) => Math.sign(t) * THREE.MathUtils.smoothstep(Math.abs(t) / (a / 2), 0.68, 0.95) * 1.1;
    normal.set(FURROW_TILT * Math.sin((x / a) * Math.PI * 8) * edge + slope(x), 1, 0.25 * (bump(x, z) - 0.5) * edge + slope(z)).normalize().toArray(normals, i * 3);
  }
  g.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  return g;
})();
function SoilLayer({ plots, stages }: { plots: FarmPlotView[]; stages: number[] }) {
  // ?v: đổi số khi thay ảnh để trình duyệt không dùng ảnh cũ trong cache
  const tex = useTexture(SOIL_KINDS.map((n) => `/textures/soil/${n}.webp?v=3`));
  const edgeMask = useMemo(soilEdgeMask, []);
  useDispose(edgeMask, (t) => t.dispose());
  const mats = useMemo(
    () =>
      tex.map((t, i) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        // dùng chính ảnh làm bump: chỗ tối (rãnh nứt, khe giữa cục đất) lõm xuống → mặt đất gồ ghề ăn sáng, không mịn phẳng
        return new THREE.MeshStandardMaterial({
          map: t, bumpMap: t, bumpScale: 6,
          roughness: SOIL_KINDS[i] === "wet" ? 0.6 : 1,
          alphaMap: edgeMask, transparent: true, alphaTest: 0.02, depthWrite: false,
        });
      }),
    [tex, edgeMask],
  );
  useDispose(mats, (ms) => ms.forEach((m) => m.dispose()));
  const groups = useMemo(() => {
    const g = new Map<SoilKind, THREE.Matrix4[]>();
    plots.forEach((p, i) => {
      const c = FARM.plots[p.plotIndex];
      if (!c) return;
      const k = soilKind(p, stages[i]!);
      const m = new THREE.Matrix4().makeRotationY((p.plotIndex % 4) * (Math.PI / 2)).setPosition(c[0], SOIL_TOP + TILE_LIFT, c[1]);
      (g.get(k) ?? g.set(k, []).get(k)!).push(m);
    });
    return [...g];
  }, [plots, stages]);
  return (
    <>
      {groups.map(([k, ms]) => (
        <instancedMesh
          key={`${k}${ms.length}`}
          args={[SOIL_GEO, mats[SOIL_KINDS.indexOf(k)]!, ms.length]}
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
// ── Mô hình cây (apps/web/public/models/crops):
// cây xomfarm có 4 nút crop__<id>__mam|lon|gan_chin|chin; cây Meshy (khoai tây, hành tây, nha đam) 1 mesh gốc nên tự thu phóng theo giai đoạn.
const XOM_URL = "/models/crops/";
const XOM: Record<string, string> = {
  wheat: "lua_mi", carrot: "ca_rot", corn: "ngo", tomato: "ca_chua",
  sugarcane: "mia", strawberry: "dau_tay", watermelon: "dua_hau", pumpkin: "bi_do",
  chili: "ot", peanut: "lac", sunflower: "huong_duong", rose: "hoa_hong",
  potato: "khoai_tay", onion: "hanh_tay", aloe: "nha_dam",
};
const xomOf = (p: FarmPlotView) => XOM[(p.cropKey ?? "").replace(/^seed_/, "")];
const MESHY_STAGE_SCALE = [0, 0.35, 0.68, 1, 0.85] as const;

// 11 GLB cây trồng dùng chung foliage.png (và 2 GLB dùng chung huong_duong_tex.png):
// dùng chung promise ImageBitmap theo URL để trình duyệt chỉ fetch/decode mỗi ảnh 1 lần thay vì lặp lại song song.
const cropBitmapCache = new Map<string, Promise<ImageBitmap>>();
const cropManager = new THREE.LoadingManager();
if (typeof createImageBitmap !== "undefined") {
  cropManager.addHandler(/\.(png|webp|jpe?g)$/i, {
    isImageBitmapLoader: true,
    load(
      url: string,
      onLoad?: (bmp: ImageBitmap) => void,
      _onProgress?: unknown,
      onError?: (err: unknown) => void,
    ) {
      let pending = cropBitmapCache.get(url);
      if (!pending) {
        pending = fetch(url)
          .then((res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
            return res.blob();
          })
          .then((blob) =>
            createImageBitmap(blob, {
              premultiplyAlpha: "none",
              colorSpaceConversion: "none",
            }),
          )
          .catch((err) => {
            cropBitmapCache.delete(url);
            throw err;
          });
        cropBitmapCache.set(url, pending);
      }
      pending.then((bmp) => onLoad?.(bmp), (err) => onError?.(err));
    },
  } as never);
}
const attachCropCache = (loader: { manager: THREE.LoadingManager }) => {
  loader.manager = cropManager;
};
// Cỡ theo cây chín của từng loại: tán rộng (ngô, ớt) thu lại cho lọt ô, cây hẹp giữ tỉ lệ ô 2 m → PS
const FIT = new Map<string, number>();
const fitScale = (scene: THREE.Object3D, id: string) => {
  if (!FIT.has(id)) {
    const ref = scene.getObjectByName(`crop__${id}__chin`) ?? scene;
    const size = new THREE.Box3().setFromObject(ref).getSize(new THREE.Vector3());
    FIT.set(id, Math.min(PS * 0.42, (PS * 0.8) / Math.max(size.x, size.z)));
  }
  return FIT.get(id)!;
};
const WITHER = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardNodeMaterial>();
const withered = (m: THREE.MeshStandardMaterial) => {
  if (!WITHER.has(m)) {
    const w = new THREE.MeshStandardNodeMaterial();
    // Giữ các thuộc tính glTF, gồm map và alpha test của lá mỏng.
    THREE.MeshStandardMaterial.prototype.copy.call(w, m);
    const baseColor = vec4(color(m.color), 1);
    const base = m.map ? baseColor.mul(texture(m.map)) : baseColor;
    // giữ sáng tối của lá, đổi sang nâu vàng rơm: nhìn ra cây khô chứ không thành cục than
    w.colorNode = vec4(color("#d9a35c").mul(luminance(base.rgb).mul(1.1).add(0.16)), base.a);
    WITHER.set(m, w);
  }
  return WITHER.get(m)!;
};

function XomLayer({
  files,
  plots,
  visuals,
}: {
  files: string[];
  plots: FarmPlotView[];
  visuals: ReturnType<typeof cropVisualStage>[];
}) {
  const gltfs = useGLTF(
    files.map((f) => `${XOM_URL}${f}.glb`),
    true,
    true,
    attachCropCache as never,
  );
  // nodes + danh sách lắc gió tạo chung 1 memo (thuần, Strict Mode gọi 2 lần cũng không lẫn clone cũ)
  const { nodes, sway } = useMemo(() => {
    const sway: { o: THREE.Object3D; ph: number; k: number }[] = [];
    const nodes = plots.flatMap((p, i) => {
        const id = xomOf(p);
        const { stage: s, model } = visuals[i]!;
        const c = FARM.plots[p.plotIndex];
        if (!id || !model || !c) return [];
        const root = gltfs[files.indexOf(id)]!.scene;
        const staged = root.getObjectByName(`crop__${id}__${model}`);
        const src = staged ?? root;
        // ponytail: clone từng ô (≤48 ô, vài mesh mỗi cây); chuyển sang instancing nếu số lần vẽ thành vấn đề
        const o = src.clone();
        o.traverse((m) => {
          const mesh = m as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = mesh.receiveShadow = true;
          (mesh.material as THREE.Material).side = THREE.DoubleSide; // tấm lá mỏng 1 mặt
          if (s === 4) mesh.material = withered(mesh.material as THREE.MeshStandardMaterial);
        });
        o.position.set(c[0], SOIL_TOP + TILE_LIFT, c[1]);
        o.rotation.y = ((p.plotIndex * 2.39996) % (Math.PI * 2)) - Math.PI;
        const stageScale = staged ? (s === 4 ? 0.85 : 1) : MESHY_STAGE_SCALE[s]!;
        o.scale.setScalar(fitScale(root, id) * stageScale);
        if (s === 4) o.rotation.z = 0.25; // héo: rũ nghiêng
        else sway.push({ o, ph: p.plotIndex * 1.7, k: s === 1 ? 0.5 : 1 });
        return [<primitive key={p.plotIndex} object={o} />];
      });
    return { nodes, sway };
  }, [gltfs, plots, visuals]);
  useFrame(({ clock }) => {
    // Gió: nghiêng quanh gốc theo 2 sóng lệch pha từng ô (cả ruộng gợn như sóng, không lắc đồng loạt); mầm lắc nhẹ hơn
    const t = clock.elapsedTime;
    for (const { o, ph, k } of sway) {
      const g = Math.sin(t * 1.3 + ph) + 0.4 * Math.sin(t * 3.1 + ph * 2.3);
      o.rotation.x = WIND * k * g;
      o.rotation.z = WIND * 0.6 * k * Math.cos(t * 1.1 + ph);
    }
  });
  return <>{nodes}</>;
}
// Biên độ nghiêng do gió (radian) — hiệu ứng hình ảnh, không phải số gameplay
const WIND = 0.05;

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
  if (p.fertilized) for (let k = 0; k < 26; k++) add("fert", box(0.025, 0.02, 0.025), [cx + rnd() * PS * 0.4, SOIL_TOP + 0.05, cz + rnd() * PS * 0.4], E(0, rnd() * 3, 0), 0.05);
  // ── Cỏ dại: bụi cao viền quanh mép ô (khác hẳn lá cây trồng ở giữa)
  if (p.hasWeed)
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 + rnd() * 0.3;
      const wx = cx + Math.cos(a) * PS * 0.4,
        wz = cz + Math.sin(a) * PS * 0.4;
      for (let j = 0; j < 5; j++) leafBlade("weed", wx + rnd() * 0.08, wz + rnd() * 0.08, 0.3 + Math.abs(rnd()) * 0.2, rnd() * 6, 0.35);
    }
  // Giai đoạn gieo hạt: đắp ụ đất nhỏ kèm hạt giống thay cho asset Cozy Farm ngoài repo
  if (s === 0) {
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + rnd() * 0.4;
      const sx = cx + Math.cos(a) * 0.14;
      const sz = cz + Math.sin(a) * 0.14;
      ball("ridge", 0.06, sx, SOIL_TOP + 0.005, sz, 0.45);
      ball("seed", 0.032, sx, SOIL_TOP + 0.022, sz, 0.7);
    }
    return;
  }
  // Cây vẽ bằng mô hình GLB (XomLayer): chỉ thêm sâu bò quanh gốc rồi thôi
  if (s < 0 || xomOf(p)) {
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
  const season = CROPS_CONFIG[p.cropKey ?? ""]?.season;
  if (s > 1 && season) {
    const wilted = s === 4;
    const base = v(x, SOIL_TOP, z);
    const flower = (px: number, py: number, pz: number, shade: P, petals: number, radius: number) => {
      for (let k = 0; k < petals; k++) {
        const theta = k * 2 * Math.PI / petals;
        ball(shade, radius * 0.46, px + Math.cos(theta) * radius, py, pz + Math.sin(theta) * radius, 0.45);
      }
      ball("gold", radius * 0.52, px, py, pz, 0.55);
    };
    if (season === SEASON.SPRING) {
      const fork = v(x, SOIL_TOP + 0.25 * g, z);
      rod(wilted ? "wither" : "brown", base, fork, 0.024 * g);
      for (let k = 0; k < 5; k++) {
        const theta = k * 2.4;
        const tip = v(x + Math.cos(theta) * 0.3 * g, SOIL_TOP + (wilted ? 0.25 : 0.5 + k * 0.09) * g, z + Math.sin(theta) * 0.3 * g);
        rod(wilted ? "wither" : "brown", fork, tip, 0.012 * g);
        if (s === 3) flower(tip.x, tip.y, tip.z, "blossom", 5, 0.062 * g);
        else leafPad(leaf, tip.x, tip.y, tip.z, 0.065 * g, theta);
      }
    } else if (season === SEASON.AUTUMN) {
      for (let k = 0; k < 8; k++) {
        const theta = k * 2.4;
        const tip = v(x + Math.cos(theta) * 0.24 * g, SOIL_TOP + (wilted ? 0.27 : 0.48 + 0.18 * rnd()) * g, z + Math.sin(theta) * 0.24 * g);
        rod(leaf, base, tip, 0.013 * g);
        leafBlade(leaf, x, z, 0.52 * g, theta, wilted ? 1.2 : 0.55);
        if (s === 3) ball("rice", 0.027 * g, tip.x, tip.y, tip.z, 2.7);
      }
    } else {
      const lotus = season === SEASON.SUMMER;
      const stems = lotus ? 3 : 6;
      for (let k = 0; k < stems; k++) {
        const theta = k * 2.4;
        const tip = v(x + Math.cos(theta) * 0.22 * g, SOIL_TOP + (wilted ? 0.17 : lotus ? 0.55 + k * 0.1 : 0.35 + k * 0.05) * g, z + Math.sin(theta) * 0.22 * g);
        rod(leaf, base, tip, 0.013 * g);
        leafPad(leaf, tip.x, SOIL_TOP + 0.16 * g, tip.z, (lotus ? 0.17 : 0.055) * g, theta);
        if (s === 3) {
          flower(tip.x, tip.y, tip.z, lotus ? "pink" : "white", lotus ? 7 : 8, (lotus ? 0.1 : 0.054) * g);
          if (lotus) flower(tip.x, tip.y + 0.03 * g, tip.z, "blossom", 6, 0.065 * g);
        }
      }
    }
  } else if (s === 1) {
    // mầm: cuống ngắn + 2 lá mầm xanh non xoè (giống nhau mọi loại, như mầm thật)
    rod("sprout", v(x, SOIL_TOP, z), v(x, SOIL_TOP + 0.12, z), 0.012);
    for (const yaw of [0, Math.PI]) leafPad("sprout", x, SOIL_TOP + 0.12, z, 0.07, yaw + rnd() * 0.3);
  } else {
    const lean = s === 4 ? 1.25 : 0.35; // héo: lá gục sát đất
    switch (look.kind) {
      case "root": {
        // lá lông chim: 7 cuống mảnh vươn xoè, mỗi cuống đính lá chét nhỏ so le (như ngọn cà rốt thật)
        for (let k = 0; k < 7; k++) {
          const yaw = (k / 7) * Math.PI * 2 + rnd() * 0.4,
            len = (0.28 + Math.abs(rnd()) * 0.12) * g,
            tilt = lean + (s === 4 ? 0 : Math.abs(rnd()) * 0.25);
          const tip = v(x + Math.sin(yaw) * Math.sin(tilt) * len, SOIL_TOP + Math.cos(tilt) * len, z + Math.cos(yaw) * Math.sin(tilt) * len);
          rod(leaf, v(x, SOIL_TOP, z), tip, 0.006 * SCALE);
          for (let j = 1; j <= 4; j++) {
            const t = 0.3 + j * 0.17,
              px = x + (tip.x - x) * t,
              py = SOIL_TOP + (tip.y - SOIL_TOP) * t,
              pz = z + (tip.z - z) * t;
            for (const side of [-1, 1]) leafPad(leaf, px, py, pz, 0.035 * g * (1.2 - t * 0.5), yaw + side * 1.1 + Math.PI / 2);
          }
        }
        if (s === 3)
          // 3 vai củ chụm lại nhô khỏi mặt đất: đầu củ tròn, thân thuôn chìm xuống đất
          for (let k = 0; k < 3; k++) {
            const a = (k / 3) * Math.PI * 2 + 0.4,
              rx = x + Math.cos(a) * 0.05 * SCALE,
              rz = z + Math.sin(a) * 0.05 * SCALE;
            add(look.fruit, new THREE.ConeGeometry(0.035 * SCALE, 0.12 * SCALE, 8).rotateX(Math.PI), [rx, SOIL_TOP - 0.03, rz], E(Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2), 0.08);
            ball(look.fruit, 0.035 * SCALE, rx, SOIL_TOP + 0.075, rz, 0.5);
          }
        break;
      }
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

// ── Bong bóng việc cần làm nổi trên ô (kiểu game nông trại): đĩa xanh nhạt viền vàng phát sáng, giữa là ảnh vật phẩm/dụng cụ
// (ảnh trong apps/web/public/icons). Chín → ảnh nông sản đúng loại; ô trống → túi hạt; nhiều việc thì hiện việc gấp nhất.
type Need = "ready" | "dead" | "bug" | "weed" | "dry" | "sow";
const NEED_IMG: Record<Exclude<Need, "ready">, string> = {
  dead: "/icons/care/shovel.webp",
  bug: "/icons/care/pest.webp",
  weed: "/icons/care/weed.webp",
  dry: "/icons/care/water.webp",
  sow: "/icons/care/sow.webp",
};
// khớp CROP_IMG trong apps/web/src/components/ItemIcon.tsx (ảnh nông sản theo loại cây)
const CROP_IMG: Record<string, string> = {
  ...Object.fromEntries(SEASONAL_CROPS.map(crop => [crop.code.slice(5), `/icons/crops/${crop.productCode}.webp`])),
  wheat: "item_lua_mi", carrot: "carrot_item", corn: "corn_item", tomato: "item_ca_chua", strawberry: "strawberry_item",
  potato: "potato_item", watermelon: "watermelon_item", peanut: "item_lac", sunflower: "sunflower_item", onion: "item_hanh_tim",
  pumpkin: "pumpkin_item", chili: "chili_item", sugarcane: "item_mia", rose: "item_hoa_hong",
};
function needOf(p: FarmPlotView, s: number): [Need, string] | null {
  if (s < 0) return ["sow", NEED_IMG.sow];
  if (s === 3) {
    const c = CROP_IMG[(p.cropKey ?? "").replace(/^seed_/, "")];
    return ["ready", c ? `/icons/crops/${c}.webp` : "/icons/actions/item_harvest_basket.webp"];
  }
  if (s === 4) return ["dead", NEED_IMG.dead];
  if (p.hasBug) return ["bug", NEED_IMG.bug];
  if (p.hasWeed) return ["weed", NEED_IMG.weed];
  if (!p.hasWater && p.status === "GROWING") return ["dry", NEED_IMG.dry];
  return null;
}
const BUBBLE_SIZE = 0.42;
const BUBBLE_RANGE = 11; // m từ camera, đủ thấy các ô quanh người chơi
const bubbleTex = new Map<string, THREE.CanvasTexture>();
function bubbleMaterial(src: string) {
  let t = bubbleTex.get(src);
  if (!t) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    // quầng vàng cam mờ + viền vàng + đĩa xanh nhạt
    const halo = g.createRadialGradient(64, 64, 40, 64, 64, 64);
    halo.addColorStop(0, "rgba(255,190,60,0.9)");
    halo.addColorStop(1, "rgba(255,170,40,0)");
    g.fillStyle = halo;
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = "#f2a72a";
    g.beginPath();
    g.arc(64, 64, 50, 0, Math.PI * 2);
    g.fill();
    const disc = g.createRadialGradient(56, 52, 6, 64, 64, 44);
    disc.addColorStop(0, "#f2fbd8");
    disc.addColorStop(1, "#c4e58a");
    g.fillStyle = disc;
    g.beginPath();
    g.arc(64, 64, 44, 0, Math.PI * 2);
    g.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    // ảnh tải xong mới vẽ vào giữa đĩa rồi báo cập nhật texture
    const img = new Image();
    img.onload = () => {
      const sz = 76;
      g.save();
      g.beginPath();
      g.arc(64, 64, 44, 0, Math.PI * 2);
      g.clip();
      g.drawImage(img, 64 - sz / 2, 64 - sz / 2, sz, sz);
      g.restore();
      tex.needsUpdate = true;
    };
    img.src = src;
    t = tex;
    bubbleTex.set(src, t);
  }
  return t;
}

function Bubbles({ plots, stages }: { plots: FarmPlotView[]; stages: number[] }) {
  const group = useRef<THREE.Group>(null);
  // nhún lên xuống lệch pha theo ô, bong bóng "Chín" nhún mạnh hơn cho nổi bật
  // xa ruộng chỉ còn bong bóng "Chín" để không che kín cây; lại gần mới hiện đủ việc
  useFrame(({ clock, camera }) => {
    group.current?.children.forEach((o, i) => {
      const ready = o.userData.need === "ready";
      const distance = Math.hypot(camera.position.x - o.position.x, camera.position.z - o.position.z);
      o.visible = ready || distance < BUBBLE_RANGE;
      // đứng sát thì thu nhỏ, không để một bong bóng choán màn hình
      o.scale.setScalar(BUBBLE_SIZE * THREE.MathUtils.clamp(distance / 6, 0.45, 1));
      o.position.y = o.userData.y + Math.sin(clock.elapsedTime * (ready ? 4 : 2.2) + i) * (ready ? 0.08 : 0.04);
    });
  });
  return (
    <group ref={group}>
      {plots.map((p, i) => {
        const n = needOf(p, stages[i]!);
        const at = FARM.plots[p.plotIndex];
        if (!n || !at) return null;
        const y = n[0] === "sow" ? 0.75 : 1.35; // túi hạt nằm thấp sát ô trống
        return (
          <sprite key={p.plotIndex} position={[at[0], y, at[1]]} userData={{ y, need: n[0] }} renderOrder={5}>
            <spriteMaterial map={bubbleMaterial(n[1])} transparent depthWrite={false} />
          </sprite>
        );
      })}
    </group>
  );
}

export function FarmCrops({ bridge, plots, unlocked, clock, showLabels = false }: { bridge: GameBridge; plots: FarmPlotView[]; unlocked: number; clock: () => number; showLabels?: boolean }) {
  // tính lại giai đoạn mỗi 5 giây; chỉ dựng hình khi chữ ký đổi
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 5000);
    return () => clearInterval(id);
  }, []);
  // Chỉ làm ấm các mẫu cây còn lại sau khi vườn đã mở xong, không chặn lúc vào thành phố
  useEffect(() => {
    const id = setTimeout(() => {
      for (const f of Object.values(XOM)) {
        useGLTF.preload(`${XOM_URL}${f}.glb`, true, true, attachCropCache as never);
      }
    }, 1500);
    return () => clearTimeout(id);
  }, []);
  const now = clock();
  const visuals = plots.map((p) => cropVisualStage(p, now));
  const stages = visuals.map(({ stage }) => stage);
  const plantedFiles = useMemo(() => {
    const seen = new Set<string>();
    for (let i = 0; i < plots.length; i++) {
      const f = xomOf(plots[i]!);
      if (f && visuals[i]?.model) seen.add(f);
    }
    return [...seen];
  }, [plots, visuals]);
  const sig = plots.map((p, i) => `${p.plotIndex}:${p.cropKey}:${stages[i]}:${+p.hasWater}${+p.hasBug}${+p.hasWeed}`).join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ dựng lại khi chữ ký đổi
  const geos = useMemo(() => build(plots, stages), [sig]);
  useDispose(geos, (gs) => gs.forEach(([, g]) => g.dispose()));
  // Cây trồng đã mọc lớn (giai đoạn ≥ 2) chặn giữa luống nhưng chừa lối lách quanh ô và nhảy/lộn qua được (cao 0,65 m)
  useEffect(() => {
    setDynamicGroup(
      "crops",
      plots.flatMap((p, i) => {
        const s = stages[i] ?? -1;
        const at = FARM.plots[p.plotIndex];
        return s >= 2 && s <= 4 && at
          ? [{ kind: "circle" as const, x: at[0], z: at[1], r: 0.18, height: 0.65 }]
          : [];
      }),
    );
    return () => setDynamicGroup("crops", []);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sig phản ánh đầy đủ plots và stages
  }, [sig]);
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
  const nearest = useRef<() => number>(() => -1);
  nearest.current = () => {
    let best = -1;
    let bestDistance = 1.3;
    for (let i = 0; i < Math.min(unlocked, FARM.plots.length); i++) {
      const [x, z] = FARM.plots[i]!;
      const distance = Math.max(Math.abs(playerPos.x - x), Math.abs(playerPos.z - z)) - 0.8;
      if (distance < bestDistance) [best, bestDistance] = [i, distance];
    }
    return best;
  };
  useContextInteraction(bridge, () => {
    const index = nearest.current();
    if (index < 0) return null;
    const [x, z] = FARM.plots[index]!;
    const status = plots.find((plot) => plot.plotIndex === index)?.status;
    return {
      id: `plot:${index}`,
      kind: status === "READY" ? CONTEXT_ACTION.HARVEST
        : status === "EMPTY" ? CONTEXT_ACTION.SOW : CONTEXT_ACTION.TEND,
      distance: Math.hypot(playerPos.x - x, playerPos.z - z),
      activate: () => openPlot(index),
    };
  });

  // E: mở ô đất gần nhất trong 1,3 m (NPC ở ngoài ngõ nên không tranh phím với bảng NPC)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (e.code !== "KeyE" || e.repeat || (el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable))) return;
      const best = nearest.current();
      if (best >= 0) openPlotRef.current(best);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const hit = (_i: number) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation(); // không để mặt đất nhận cú bấm (đi tới chỗ bấm)
    document.body.style.cursor = "";
    // camera thấp: tia bấm chạm thành khối của ô phía trước trước → chọn ô có trục đứng gần tia nhất, không lấy khối trúng đầu tiên
    const n = Math.min(unlocked + 1, FARM.plots.length);
    let i = -1, bd = Infinity;
    const q = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      const [x, z] = FARM.plots[k]!;
      for (const y of [0.05, 0.4, 0.8, 1.2]) {
        const d = e.ray.distanceToPoint(q.set(x, y, z));
        if (d < bd) [i, bd] = [k, d];
      }
    }
    if (i < 0) return;
    if (i < unlocked) openPlot(i);
    else bridge.emit({ type: "buyPlot", plotIndex: i });
  };
  const over = () => (document.body.style.cursor = "pointer");
  const out = () => (document.body.style.cursor = "");
  return (
    <>
      {geos.map(([p, g]) => (
        // CROP_MAT dùng chung: không để R3F huỷ khi 1 phần (vd. cỏ) biến mất; hình tự huỷ ở effect phía trên
        <mesh key={p} geometry={g} material={CROP_MAT} dispose={null} castShadow={p !== "wet" && p !== "weed"} receiveShadow>
        </mesh>
      ))}
      <Suspense fallback={null}>
        <SoilLayer plots={plots} stages={stages} />
        {plantedFiles.length > 0 && (
          <XomLayer files={plantedFiles} plots={plots} visuals={visuals} />
        )}
      </Suspense>
      <Bubbles plots={plots} stages={stages} />
      {showLabels && plots.map((plot) => {
        const crop = plot.cropKey ? CROPS_CONFIG[plot.cropKey] : undefined;
        const at = FARM.plots[plot.plotIndex];
        if (!crop || !at || !plot.harvestDueAt || plot.status === "WITHERED") return null;
        return <FarmCountdown key={plot.plotIndex} position={[at[0], 1.8, at[1]]} entries={[{
          label: crop.name,
          finishAt: Date.parse(plot.harvestDueAt) - (now - Date.now()),
          done: crop.name,
        }]} />;
      })}
      {/* vùng bấm vô hình phủ mỗi ô đã mở + ô kế tiếp (biển MUA) */}
      {FARM.plots.slice(0, Math.min(unlocked + 1, FARM.plots.length)).map(([x, z], i) => (
        <mesh key={i} position={[x, 0.3, z]} onClick={hit(i)} onPointerOver={over} onPointerOut={out}>
          <boxGeometry args={[PS, 0.6, PS]} />
          <meshBasicMaterial visible={false} />
        </mesh>
      ))}
    </>
  );
}
