"use client";

// Bàn Cờ Cá Ngựa 3D dựng procedural bằng Three.js (0 file .glb): lazy-load từ cangua.tsx.
// Chỉ đọc view + gọi lại onPickMove/onPickHorse; luật và nước đi vẫn do server quyết định.
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { holdPause3d } from "../../../lib/pause-3d";
import { sfx } from "../../../lib/minigame-sfx";
import { createDice } from "./dice-three";
import { heading, homeRC, horseRC, stableCenter, stepHeight, trackRC, world, type RC } from "./cangua-layout";

export type Quality = "low" | "med" | "high";
/** Góc camera: nghiêng mặc định, nhìn thẳng từ trên, hoặc bám theo ngựa vừa đi / chuồng tới lượt. */
export type CamMode = "tilt" | "top" | "follow";
export interface Move3D { horse: number; to: number; portal?: boolean; kick?: { seat: number; horse: number } }
export interface View3D {
  colors: number[];
  horses: number[][];
  turn: number;
  phase: "roll" | "move";
  dice: number[];
  rules: { fun: boolean };
  moves: Move3D[];
  result: { winners: number[] } | null;
}

interface Props {
  view: View3D;
  mySeat: number | null;
  myTurn: boolean;
  hover: number | null;
  selHorse: number | null;
  quality: Quality;
  cam: CamMode;
  onPickMove: (i: number) => void;
  onPickHorse: (h: number) => void;
}

const HEX = ["#d9453b", "#3a6fd8", "#3c9a46", "#e0b020"];
const SAFE = [0, 7, 14, 21, 28, 35, 42, 49];
const PORTALS = [3, 17, 31, 45];
const QUALITY = {
  low: { aa: false, dpr: 1, shadow: false },
  med: { aa: true, dpr: 1.5, shadow: false },
  high: { aa: true, dpr: 2, shadow: true },
} as const;

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// ── Hình khối procedural ──
function roundRect(w: number, r: number) {
  const s = new THREE.Shape();
  const h = w / 2;
  s.moveTo(-h + r, -h);
  s.lineTo(h - r, -h);
  s.quadraticCurveTo(h, -h, h, -h + r);
  s.lineTo(h, h - r);
  s.quadraticCurveTo(h, h, h - r, h);
  s.lineTo(-h + r, h);
  s.quadraticCurveTo(-h, h, -h, h - r);
  s.lineTo(-h, -h + r);
  s.quadraticCurveTo(-h, -h, -h + r, -h);
  return s;
}

/** Đầu quân mã nhìn nghiêng, đùn dày thành khối. */
function knightGeo() {
  const s = new THREE.Shape();
  const pts: [number, number][] = [
    [-0.2, 0], [0.2, 0], [0.18, 0.18], [0.1, 0.3], [0.2, 0.42], [0.3, 0.5], [0.3, 0.6], [0.16, 0.66],
    [0.06, 0.78], [0, 0.72], [-0.08, 0.8], [-0.12, 0.66], [-0.2, 0.5], [-0.22, 0.3], [-0.16, 0.15],
  ];
  s.moveTo(...pts[0]!);
  pts.slice(1).forEach((p) => s.lineTo(...p));
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
  g.translate(0, 0, -0.1);
  // Profile vẽ hướng +x; xoay để mặt ngựa nhìn theo +z (chiều chạy)
  g.rotateY(-Math.PI / 2);
  return g;
}

function textTexture(text: string, bg: string, fg = "#fff", size = 128) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  if (bg) {
    g.fillStyle = bg;
    g.beginPath();
    g.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = fg;
  g.font = `900 ${size * 0.55}px system-ui, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, size / 2, size / 2 + size * 0.04);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function labelTexture(text: string, bg: string) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 72;
  const g = c.getContext("2d")!;
  g.fillStyle = bg;
  g.beginPath();
  g.roundRect(4, 4, 248, 64, 32);
  g.fill();
  g.fillStyle = "#fff";
  g.font = "900 34px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 128, 38);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ── Tween đơn giản theo thời gian, chạy trong vòng render ──
interface Tween { t0: number; dur: number; step: (k: number) => void; done?: () => void }

export default function CaNgua3D(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef(props);
  live.current = props;
  // Cầu nối giữa effect dựng cảnh (chạy 1 lần) và effect đồng bộ view
  const api = useRef<{ sync: (v: View3D, prev: View3D | null) => void; marks: () => void; cam: () => void } | null>(null);
  const prevView = useRef<View3D | null>(null);

  useEffect(() => holdPause3d(), []);

  useEffect(() => {
    const el = host.current!;
    const Q = QUALITY[props.quality];
    const reduce = reducedMotion();
    const renderer = new THREE.WebGLRenderer({ antialias: Q.aa, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.dpr));
    renderer.shadowMap.enabled = Q.shadow;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#cfe6b8");
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 19, 14);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0, 0.5);
    controls.enableDamping = true;
    controls.minDistance = 10;
    controls.maxDistance = 32;
    controls.maxPolarAngle = Math.PI * 0.42;
    controls.update();

    // Đèn dựng sẵn một lần; 2 PointLight cường độ 0 dùng để loé khi đá ngựa/thắng (không thêm đèn lúc chạy)
    scene.add(new THREE.HemisphereLight("#fffaf0", "#6f8f4a", 1.6));
    const sun = new THREE.DirectionalLight("#fff3d6", 2.2);
    sun.position.set(6, 14, 8);
    sun.castShadow = Q.shadow;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10 });
    scene.add(sun);
    const flashA = new THREE.PointLight("#ff6a3a", 0, 8);
    const flashB = new THREE.PointLight("#ffd479", 0, 10);
    flashA.position.y = flashB.position.y = 2;
    scene.add(flashA, flashB);

    const disposables: { dispose(): void }[] = [];
    const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);
    const mat = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
      keep(new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra }));

    // Hình phẳng vẽ trên mặt xy → nằm xuống mặt bàn
    const flat = <G extends THREE.BufferGeometry>(g: G) => keep(g.rotateX(-Math.PI / 2));

    // Đế gỗ sáng + mặt giấy kem như bàn cờ in: màu phe nổi rõ hơn trên nền sáng
    const base = new THREE.Mesh(keep(new THREE.BoxGeometry(16.2, 0.5, 16.2)), mat("#d49a52"));
    base.position.y = -0.3;
    base.receiveShadow = true;
    const lawn = new THREE.Mesh(keep(new THREE.BoxGeometry(15.6, 0.1, 15.6)), mat("#f3ecdd"));
    lawn.position.y = -0.02;
    lawn.receiveShadow = true;
    scene.add(base, lawn);

    // 56 ô đường đua bo góc gom 1 InstancedMesh, nhuộm màu cạnh; ô xuất quân đậm màu
    const tileGeo = keep(new THREE.ExtrudeGeometry(roundRect(0.88, 0.14), { depth: 0.1, bevelEnabled: false }));
    tileGeo.rotateX(-Math.PI / 2);
    const tiles = new THREE.InstancedMesh(tileGeo, mat("#ffffff"), 56);
    const m4 = new THREE.Matrix4();
    const col = new THREE.Color();
    for (let sq = 0; sq < 56; sq++) {
      const [x, z] = world(trackRC(sq));
      m4.makeTranslation(x, 0.03, z);
      tiles.setMatrixAt(sq, m4);
      const arm = new THREE.Color(HEX[Math.floor(sq / 14)]!);
      tiles.setColorAt(sq, sq % 14 === 0 ? arm : col.set("#fdfbf6"));
    }
    tiles.receiveShadow = true;
    scene.add(tiles);
    // Mũi tên trắng trên ô xuất quân, chỉ theo chiều chạy
    const arrowMat = keep(new THREE.MeshBasicMaterial({ map: keep(textTexture("➜", "", "#ffffff")), transparent: true }));
    const arrowGeo = keep(new THREE.PlaneGeometry(0.6, 0.6));
    for (let c = 0; c < 4; c++) {
      const [x, z] = world(trackRC(c * 14));
      const a = new THREE.Mesh(arrowGeo, arrowMat);
      a.rotation.set(-Math.PI / 2, 0, heading(c * 14) - Math.PI / 2);
      a.position.set(x, 0.14, z);
      scene.add(a);
    }

    // Tâm bàn: 4 tam giác màu chỉ vào cầu thang đích của từng phe
    const tri = new THREE.Shape();
    tri.moveTo(0, 0);
    tri.lineTo(-1.5, 1.5);
    tri.lineTo(1.5, 1.5);
    const triGeo = flat(new THREE.ShapeGeometry(tri));
    for (let c = 0; c < 4; c++) {
      const t = new THREE.Mesh(triGeo, mat(HEX[c]!, { transparent: true, opacity: 0.85 }));
      const [hx, hz] = world(homeRC(c, 1));
      t.rotation.y = Math.atan2(hx, hz) + Math.PI;
      t.position.y = 0.06;
      scene.add(t);
    }

    // Bậc đích 1..6 cao dần về tâm, số vẽ CanvasTexture (6 texture dùng chung 4 màu)
    const stepGeo = keep(new THREE.BoxGeometry(0.86, 1, 0.86));
    const numTex = [1, 2, 3, 4, 5, 6].map((n) => keep(textTexture(String(n), "", "#ffffff")));
    const numMats = numTex.map((t) => keep(new THREE.MeshBasicMaterial({ map: t, transparent: true })));
    const numGeo = keep(new THREE.PlaneGeometry(0.6, 0.6));
    for (let c = 0; c < 4; c++) {
      const m = mat(new THREE.Color(HEX[c]!).lerp(new THREE.Color("#ffffff"), 0.08).getStyle());
      for (let n = 1; n <= 6; n++) {
        const [x, z] = world(homeRC(c, n));
        const h = stepHeight(n);
        const step = new THREE.Mesh(stepGeo, m);
        step.scale.y = h;
        step.position.set(x, h / 2, z);
        step.castShadow = step.receiveShadow = true;
        const num = new THREE.Mesh(numGeo, numMats[n - 1]!);
        num.rotation.x = -Math.PI / 2;
        num.position.set(x, h + 0.005, z);
        scene.add(step, num);
      }
    }

    // 4 chuồng góc: sân màu + hàng rào (cột & thanh gom 2 InstancedMesh) + nhà chuồng nhỏ
    const postGeo = keep(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 6));
    const railGeo = keep(new THREE.BoxGeometry(1, 0.05, 0.05));
    const posts = new THREE.InstancedMesh(postGeo, mat("#8a5a2a"), 4 * 4 * 7);
    const rails = new THREE.InstancedMesh(railGeo, mat("#a06a32"), 4 * 4 * 6 * 2);
    let pi = 0, ri = 0;
    const q = new THREE.Quaternion();
    // Hàng rào thu vào trong sân để còn viền màu bo góc bên ngoài
    const FENCE = 2.1;
    const yardBorderGeo = flat(new THREE.ExtrudeGeometry(roundRect(6.1, 0.7), { depth: 0.02, bevelEnabled: false }));
    const yardGeo = flat(new THREE.ExtrudeGeometry(roundRect(5.75, 0.55), { depth: 0.02, bevelEnabled: false }));
    const glowGeo = flat(new THREE.RingGeometry(2.55, 2.8, 48));
    const turnGlow: THREE.Mesh[] = [];
    for (let c = 0; c < 4; c++) {
      const [cx, cz] = world(stableCenter(c));
      // Sân bo góc: viền đậm màu phe + lòng sân nhạt (kiểu bàn in)
      const border = new THREE.Mesh(yardBorderGeo, mat(HEX[c]!));
      const yard = new THREE.Mesh(yardGeo, mat(new THREE.Color(HEX[c]!).lerp(new THREE.Color("#ffffff"), 0.72).getStyle()));
      border.position.set(cx, 0.035, cz);
      yard.position.set(cx, 0.06, cz);
      border.receiveShadow = yard.receiveShadow = true;
      scene.add(border, yard);
      // Vòng sáng quanh chuồng, chỉ bật khi tới lượt màu này
      const glowMat = keep(new THREE.MeshBasicMaterial({ color: HEX[c]!, transparent: true, opacity: 0.7, depthWrite: false }));
      const glow = new THREE.Mesh(glowGeo, glowMat);
      glow.position.set(cx, 0.09, cz);
      glow.visible = false;
      scene.add(glow);
      turnGlow.push(glow);
      for (let side = 0; side < 4; side++) {
        for (let k = 0; k <= 6; k++) {
          const t = -FENCE + k * (FENCE / 3);
          const [px, pz] = side === 0 ? [t, -FENCE] : side === 1 ? [FENCE, t] : side === 2 ? [-t, FENCE] : [-FENCE, -t];
          m4.makeTranslation(cx + px, 0.2, cz + pz);
          posts.setMatrixAt(pi++, m4);
          if (k < 6) {
            const h = FENCE / 6;
            const [nx, nz] = side === 0 ? [t + h, -FENCE] : side === 1 ? [FENCE, t + h] : side === 2 ? [-t - h, FENCE] : [-FENCE, -t - h];
            q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), side % 2 ? Math.PI / 2 : 0);
            for (const y of [0.14, 0.3]) {
              m4.compose(new THREE.Vector3(cx + nx, y, cz + nz), q, new THREE.Vector3(FENCE / 3, 1, 1));
              rails.setMatrixAt(ri++, m4);
            }
          }
        }
      }
      // Nhà chuồng mini ở góc ngoài sân, ngoài hàng rào
      const ox = cx + (cx < 0 ? -2.55 : 2.55), oz = cz + (cz < 0 ? -2.55 : 2.55);
      const barn = new THREE.Mesh(keep(new THREE.BoxGeometry(0.8, 0.55, 0.7)), mat("#e8d2a8"));
      barn.position.set(ox, 0.35, oz);
      const roof = new THREE.Mesh(keep(new THREE.ConeGeometry(0.85, 0.5, 4)), mat(HEX[c]!));
      roof.rotation.y = Math.PI / 4;
      roof.position.set(ox, 0.95, oz);
      barn.castShadow = roof.castShadow = true;
      scene.add(barn, roof);
    }
    posts.count = pi;
    rails.count = ri;
    posts.castShadow = rails.castShadow = true;
    scene.add(posts, rails);

    // Cúp vàng giữa bàn (LatheGeometry) + ngôi sao xoay
    const gold = mat("#e8b23a", { metalness: 0.8, roughness: 0.25, emissive: "#5a3a00", emissiveIntensity: 0.25 });
    const cupPts = [[0, 0], [0.45, 0], [0.45, 0.08], [0.15, 0.15], [0.1, 0.45], [0.2, 0.55], [0.42, 0.85], [0.46, 1.1], [0.4, 1.12], [0.2, 0.8], [0, 0.75]].map(([x, y]) => new THREE.Vector2(x, y));
    const cup = new THREE.Mesh(keep(new THREE.LatheGeometry(cupPts, 24)), gold);
    cup.position.y = 0.05;
    cup.castShadow = true;
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.14 : 0.32;
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      if (i) starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const star = new THREE.Mesh(keep(new THREE.ExtrudeGeometry(starShape, { depth: 0.08, bevelEnabled: false })), gold);
    star.position.y = 1.55;
    scene.add(cup, star);

    // Chế độ Vui: khiên trên ô an toàn, vòng xoáy tím phát sáng ở cổng dịch chuyển
    const funGroup = new THREE.Group();
    const shieldMat = keep(new THREE.MeshBasicMaterial({ map: keep(textTexture("🛡️", "")), transparent: true }));
    const shieldGeo = keep(new THREE.PlaneGeometry(0.6, 0.6));
    for (const sq of SAFE) {
      if (sq % 14 === 0) continue;
      const [x, z] = world(trackRC(sq));
      const d = new THREE.Mesh(shieldGeo, shieldMat);
      d.rotation.x = -Math.PI / 2;
      d.position.set(x, 0.14, z);
      funGroup.add(d);
    }
    const portalMat = mat("#8e4ec6", { emissive: "#b06aff", emissiveIntensity: 1.2 });
    const portals: THREE.Mesh[] = [];
    const portalTagMat = keep(new THREE.SpriteMaterial({ map: keep(labelTexture("CỔNG +14", "#8e4ec6")), transparent: true }));
    for (const sq of PORTALS) {
      const [x, z] = world(trackRC(sq));
      const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(0.3, 0.06, 8, 24)), portalMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.2, z);
      portals.push(ring);
      // Nhãn nổi để người mới hiểu vòng tím là cổng vụt
      const tag = new THREE.Sprite(portalTagMat);
      tag.scale.set(1.5, 0.42, 1);
      tag.position.set(x, 0.75, z);
      funGroup.add(tag);
      funGroup.add(ring);
    }
    scene.add(funGroup);

    // Ngựa: đầu quân mã + đế trắng + màu phe; 4 ghế × 4 con dựng sẵn, ghế trống thì ẩn
    const kGeo = keep(knightGeo());
    const baseGeo = keep(new THREE.CylinderGeometry(0.26, 0.3, 0.12, 20));
    const baseMat = mat("#fbf4e4");
    const baseRingGeo = flat(new THREE.TorusGeometry(0.29, 0.045, 8, 28));
    const horseMats = HEX.map((h) => mat(h, { roughness: 0.45 }));
    const horses: THREE.Group[][] = [0, 1, 2, 3].map(() =>
      [0, 1, 2, 3].map(() => {
        const g = new THREE.Group();
        const b = new THREE.Mesh(baseGeo, baseMat);
        // Vòng màu phe quanh đế để nhìn từ trên vẫn nhận ra ngựa của ai
        const r = new THREE.Mesh(baseRingGeo, horseMats[0]);
        r.position.y = 0.1;
        r.name = "ring";
        b.position.y = 0.06;
        const k = new THREE.Mesh(kGeo, horseMats[0]);
        k.position.y = 0.12;
        k.name = "body";
        b.castShadow = k.castShadow = true;
        g.add(b, r, k);
        g.visible = false;
        scene.add(g);
        return g;
      }),
    );

    // Pool đánh dấu nước đi: vòng sáng + ngựa ma mờ + nhãn nổi (dựng sẵn 8 bộ, chỉ bật/tắt)
    const ringGeo = keep(new THREE.RingGeometry(0.32, 0.44, 32));
    ringGeo.rotateX(-Math.PI / 2);
    const marks = Array.from({ length: 8 }, () => {
      const ringMat = keep(new THREE.MeshBasicMaterial({ color: "#ffd34d", transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
      const ring = new THREE.Mesh(ringGeo, ringMat);
      const ghostMat = keep(new THREE.MeshStandardMaterial({ color: "#ffffff", transparent: true, opacity: 0.42 }));
      const ghost = new THREE.Mesh(kGeo, ghostMat);
      const label = new THREE.Sprite(keep(new THREE.SpriteMaterial({ transparent: true, depthTest: false })));
      label.scale.set(2.6, 0.73, 1);
      ring.visible = ghost.visible = label.visible = false;
      scene.add(ring, ghost, label);
      return { ring, ghost, label, labelKey: "", move: -1, pos: new THREE.Vector3() };
    });

    // Xúc xắc 3D bo tròn ném vào sân chuồng của màu tới lượt
    const dice = createDice(scene, { size: 0.7, max: 2, reduce, castShadow: Q.shadow });

    // ── Vị trí & hoạt ảnh ──
    const tweens: Tween[] = [];
    const now = () => performance.now();
    const place = new Map<THREE.Group, number>();
    const at = (color: number, horse: number, p: number) => {
      const { rc, h } = horseRC(color, horse, p);
      const [x, z] = world(rc);
      return new THREE.Vector3(x, h, z);
    };
    const yawFor = (color: number, p: number) => (p >= 0 && p <= 55 ? heading((color * 14 + p) % 56) : Math.atan2(-world(stableCenter(color))[0], -world(stableCenter(color))[1]));
    const arc = (g: THREE.Group, from: THREE.Vector3, to: THREE.Vector3, h: number, dur: number, done?: () => void, spin = 0) =>
      tweens.push({
        t0: now(), dur: reduce ? 0 : dur,
        step: (k) => {
          g.position.lerpVectors(from, to, k);
          g.position.y += Math.sin(k * Math.PI) * h;
          if (spin) g.rotation.y += spin;
        },
        done,
      });
    // Nhiều ngựa chung ô thì xếp vòng tròn r=0.24 để không đè nhau
    const spread = (v: View3D) => {
      const groups = new Map<string, THREE.Group[]>();
      v.horses.forEach((hs, seat) =>
        hs.forEach((p, h) => {
          if (p < 0) return;
          const key = p <= 55 ? `t${(v.colors[seat]! * 14 + p) % 56}` : `h${seat}-${p}`;
          groups.set(key, [...(groups.get(key) ?? []), horses[seat]![h]!]);
        }),
      );
      return groups;
    };

    let turnColor = -1;
    // Điểm camera "Theo dõi" nhìn vào: ngựa vừa đi, không ai đi thì chuồng màu tới lượt
    const focus = new THREE.Vector3();
    let moved = false;
    const sync = (v: View3D, prev: View3D | null) => {
      moved = false;
      funGroup.visible = v.rules.fun;
      const stacks = spread(v);
      const offset = (g: THREE.Group) => {
        for (const list of stacks.values()) {
          const i = list.indexOf(g);
          if (i >= 0 && list.length > 1) {
            const a = (i / list.length) * Math.PI * 2;
            return new THREE.Vector3(Math.cos(a) * 0.24, 0, Math.sin(a) * 0.24);
          }
        }
        return new THREE.Vector3();
      };
      horses.forEach((row, seat) =>
        row.forEach((g, h) => {
          const color = v.colors[seat];
          const p = v.horses[seat]?.[h];
          if (color === undefined || p === undefined) return void (g.visible = false);
          g.visible = true;
          (g.getObjectByName("body") as THREE.Mesh).material = horseMats[color]!;
          (g.getObjectByName("ring") as THREE.Mesh).material = horseMats[color]!;
          const old = prev?.horses[seat]?.[h];
          const target = at(color, h, p).add(offset(g));
          g.rotation.y = yawFor(color, p);
          if (old === undefined || old === p || !place.has(g)) {
            g.position.copy(target);
            place.set(g, p);
            return;
          }
          place.set(g, p);
          focus.copy(target);
          moved = true;
          const from = g.position.clone();
          if (p < 0 && old >= 0) {
            // Bị đá: bay vòng cao về chuồng, xoay tít, loé đỏ
            sfx.kick();
            flashA.position.set(from.x, 2, from.z);
            flashA.intensity = 30;
            arc(g, from, target, 3, 900, undefined, 0.35);
          } else if (old < 0) {
            sfx.exit();
            arc(g, from, target, 1.2, 500);
          } else if (v.rules.fun && old <= 55 && PORTALS.includes((color * 14 + old) % 56) && p - old >= 14) {
            // Chui cổng: thu nhỏ xoay tít rồi bật ra cổng đích
            sfx.teleport();
            tweens.push({
              t0: now(), dur: reduce ? 0 : 800,
              step: (k) => {
                const s = k < 0.5 ? 1 - k * 2 : (k - 0.5) * 2;
                g.scale.setScalar(Math.max(0.05, s));
                g.rotation.y += 0.5;
                g.position.copy(k < 0.5 ? from : target);
              },
              done: () => g.scale.setScalar(1),
            });
          } else {
            // Nhảy từng ô theo đường đi, mỗi bước lộc cộc
            const path: THREE.Vector3[] = [];
            for (let s = old + 1; s <= p; s++) path.push(at(color, h, s));
            path[path.length - 1] = target;
            let i = 0;
            const next = () => {
              const a = i === 0 ? from : path[i - 1]!;
              const b = path[i++];
              if (!b) return;
              if (!reduce) sfx.step();
              arc(g, a, b, 0.35, 170, next);
            };
            next();
            if (p > 55 && old <= 55) setTimeout(() => sfx.home(), reduce ? 0 : path.length * 170);
          }
        }),
      );
      if (prev && v.dice.length && (v.dice.join() !== prev.dice.join() || (prev.phase === "roll" && v.phase === "move"))) {
        const [cx, cz] = world(stableCenter(v.colors[v.turn] ?? 0));
        dice.roll(v.dice, new THREE.Vector3(cx * 0.3, 0.07, cz * 0.3), new THREE.Vector3(cx, 0.07, cz), () => sfx.knock(false, "da"));
      }
      // Tới lượt màu nào thì chuồng màu đó toả vòng sáng nhấp nháy
      turnColor = v.result ? -1 : (v.colors[v.turn] ?? -1);
      // Theo dõi chỉ lướt khi có ngựa đi thật hoặc tới lượt mình chọn nước; đổ xúc xắc/đổi lượt thì đứng yên
      const { mySeat } = live.current;
      if (!moved && v.phase === "move" && v.turn === mySeat && mySeat !== null && v.moves.length) {
        const color = v.colors[mySeat]!;
        const pts = v.moves.flatMap((mv) => [at(color, mv.horse, v.horses[mySeat]![mv.horse]!), at(color, mv.horse, mv.to)]);
        focus.set(0, 0, 0);
        pts.forEach((p) => focus.add(p));
        focus.divideScalar(pts.length).setY(0);
        moved = true;
      }
      if (moved && live.current.cam === "follow") moveCam();
      turnGlow.forEach((gl, c) => (gl.visible = c === turnColor));
      if (v.result && !prev?.result) {
        sfx.win();
        flashB.intensity = 40;
      }
      refreshMarks();
    };

    const refreshMarks = () => {
      const { view: v, mySeat, myTurn, selHorse } = live.current;
      const list = myTurn && v.phase === "move" && mySeat !== null ? v.moves : [];
      marks.forEach((m, k) => {
        const mv = list[k];
        const show = !!mv && (selHorse === null || mv.horse === selHorse);
        m.ring.visible = m.ghost.visible = m.label.visible = show;
        m.move = show ? k : -1;
        if (!show || !mv) return;
        const color = v.colors[mySeat!]!;
        const from = v.horses[mySeat!]![mv.horse]!;
        const p = at(color, mv.horse, mv.to);
        m.pos.copy(p);
        m.ring.position.set(p.x, p.y + 0.02, p.z);
        (m.ring.material as THREE.MeshBasicMaterial).color.set(mv.kick ? "#ff4a3a" : "#ffd34d");
        m.ghost.position.set(p.x, p.y + 0.12, p.z);
        m.ghost.rotation.y = yawFor(color, mv.to);
        (m.ghost.material as THREE.MeshStandardMaterial).color.set(HEX[color]!);
        m.label.position.set(p.x, p.y + 1.25, p.z);
        const text = from < 0 ? "Xuất chuồng" : mv.kick ? `ĐÁ! ${mv.to - from} ô` : mv.to > 55 ? `Lên bậc ${mv.to - 55}` : mv.portal ? "🌀 Vụt +14" : `${mv.to - from} ô`;
        const bg = mv.kick ? "#d6332a" : from < 0 ? "#c98a10" : mv.to > 55 ? "#2f9a3a" : "#3a2a12";
        if (m.labelKey !== text + bg) {
          m.labelKey = text + bg;
          const sm = m.label.material as THREE.SpriteMaterial;
          sm.map?.dispose();
          sm.map = labelTexture(text, bg);
          sm.needsUpdate = true;
        }
      });
    };
    // Lướt camera tới góc đã chọn trong 700ms (giảm chuyển động thì nhảy thẳng)
    // Chỉ một tween camera tại một lúc: tween mới thay tween cũ, không cộng dồn kéo giật
    let camTween: Tween | null = null;
    const moveCam = () => {
      const far = camera.aspect < 0.8 ? 30 : 24;
      const mode = live.current.cam;
      const toT = mode === "follow" ? focus.clone() : new THREE.Vector3(0, 0, mode === "top" ? 0 : 0.5);
      const toP =
        mode === "top" ? new THREE.Vector3(0, far, 0.01)
        : mode === "follow" ? toT.clone().add(new THREE.Vector3(0, 13, 9.5).multiplyScalar(far / 24))
        : new THREE.Vector3(0, 19, 14).setLength(far);
      // Điểm mới quá gần điểm đang nhìn thì bỏ qua cho khỏi rung
      if (mode === "follow" && camTween === null && controls.target.distanceTo(toT) < 1.2) return;
      const old = camTween ? tweens.indexOf(camTween) : -1;
      if (old >= 0) tweens.splice(old, 1);
      const p0 = camera.position.clone(), t0 = controls.target.clone();
      camTween = {
        t0: now(), dur: reduce ? 0 : 700,
        step: (k) => {
          const e = k * k * (3 - 2 * k);
          camera.position.lerpVectors(p0, toP, e);
          controls.target.lerpVectors(t0, toT, e);
        },
        done: () => (camTween = null),
      };
      tweens.push(camTween);
    };
    api.current = { sync, marks: refreshMarks, cam: moveCam };

    // ── Chạm: chiếu ngựa/ô đích ra màn hình, bắt trong bán kính 52px; kéo xoay > 7px thì không tính chạm ──
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 7) return;
      const { view: v, mySeat, myTurn, onPickMove, onPickHorse } = live.current;
      if (!myTurn || v.phase !== "move" || mySeat === null) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const toScreen = (p: THREE.Vector3) => {
        const s = p.clone().project(camera);
        return [rect.left + ((s.x + 1) / 2) * rect.width, rect.top + ((1 - s.y) / 2) * rect.height] as const;
      };
      let best: { d: number; move?: number; horse?: number } = { d: 52 };
      marks.forEach((m) => {
        if (m.move < 0) return;
        for (const y of [0, 1.25]) {
          const [sx, sy] = toScreen(m.pos.clone().setY(m.pos.y + y));
          const d = Math.hypot(sx - e.clientX, sy - e.clientY);
          if (d < best.d) best = { d, move: m.move };
        }
      });
      horses[mySeat]!.forEach((g, h) => {
        if (!v.moves.some((mv) => mv.horse === h)) return;
        const [sx, sy] = toScreen(g.position.clone().setY(g.position.y + 0.4));
        const d = Math.hypot(sx - e.clientX, sy - e.clientY);
        if (d < best.d) best = { d, horse: h };
      });
      if (best.move !== undefined) onPickMove(best.move);
      else if (best.horse !== undefined) {
        // Ngựa chỉ có 1 nước thì đi luôn; nhiều nước thì chọn ngựa để lọc vòng sáng
        const own = v.moves.map((mv, i) => [mv, i] as const).filter(([mv]) => mv.horse === best.horse);
        if (own.length === 1) onPickMove(own[0]![1]);
        else onPickHorse(best.horse);
      }
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);

    const fit = () => {
      const w = el.clientWidth, h = el.clientHeight;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      // Màn dọc hẹp thì lùi camera để thấy trọn bàn
      moveCam();
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    fit();

    renderer.setAnimationLoop(() => {
      const t = now();
      for (let i = tweens.length - 1; i >= 0; i--) {
        const tw = tweens[i]!;
        const k = tw.dur ? Math.min(1, (t - tw.t0) / tw.dur) : 1;
        tw.step(k);
        if (k >= 1) {
          tweens.splice(i, 1);
          tw.done?.();
        }
      }
      if (!reduce) {
        star.rotation.y += 0.02;
        const glow = turnGlow[turnColor];
        if (glow) {
          (glow.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(t / 260) * 0.3;
          glow.scale.setScalar(1 + Math.sin(t / 260) * 0.03);
        }
        portals.forEach((p) => (p.rotation.z += 0.03));
        const pulse = 0.6 + Math.sin(t / 160) * 0.4;
        const hov = live.current.hover;
        marks.forEach((m) => {
          const s = m.move >= 0 && m.move === hov ? 1.3 + Math.sin(t / 90) * 0.2 : 1;
          m.ring.scale.setScalar(s);
          (m.ring.material as THREE.MeshBasicMaterial).opacity = m.move === hov ? 1 : pulse;
        });
      }
      dice.tick(t);
      flashA.intensity *= 0.9;
      flashB.intensity *= 0.95;
      controls.update();
      renderer.render(scene, camera);
    });

    if (prevView.current) sync(live.current.view, null);

    return () => {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      controls.dispose();
      dice.dispose();
      marks.forEach((m) => (m.label.material as THREE.SpriteMaterial).map?.dispose());
      disposables.forEach((d) => d.dispose());
      tiles.dispose();
      posts.dispose();
      rails.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      api.current = null;
    };
    // Dựng lại cảnh chỉ khi đổi mức chất lượng
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.quality]);

  // Đồng bộ view → vị trí/hoạt ảnh ngựa
  useEffect(() => {
    api.current?.sync(props.view, prevView.current);
    prevView.current = props.view;
  }, [props.view]);

  useEffect(() => {
    api.current?.cam();
  }, [props.cam]);

  // Đổi lượt/ngựa đang chọn thì vẽ lại vòng sáng nước đi
  useEffect(() => {
    api.current?.marks();
  }, [props.myTurn, props.selHorse, props.mySeat]);

  return <div ref={host} className="cn3d-canvas" aria-label="Bàn Cờ Cá Ngựa 3D" role="img" />;
}

export type { RC };
