"use client";

// Bàn rừng Cờ Thú 3D: dựng toàn bộ bằng hình khối three.js (0 file .glb).
// Chạy 60fps khi có tween, đứng yên ~30fps cho nước gợn/cờ bay; giảm chuyển động hoặc tab ẩn thì chỉ vẽ khi cần.
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { holdPause3d } from "../../../lib/pause-3d";
import { diffMove, isWeak } from "./cothu";

interface Props {
  board: readonly number[];
  terrain: readonly string[];
  flip: boolean;
  sel: number | null;
  targets: Set<number>;
  movable: Set<number>;
  last: { from: number; to: number } | null;
  onPick: (i: number) => void;
}

const SIDE = ["#2f7de1", "#e2483d"] as const;
const TILE = 0.96;

/** PRNG cố định để cây cối rìa bàn lần nào dựng cũng giống nhau. */
function seeded(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

function noiseTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = seeded(7);
  for (let i = 0; i < 64 * 64; i++) {
    const v = 215 + Math.floor(r() * 40);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(i % 64, Math.floor(i / 64), 1, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function rankTexture(text: string, color: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = color;
  g.beginPath();
  g.arc(32, 32, 28, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = "#fff";
  g.stroke();
  g.fillStyle = "#fff";
  g.font = "900 38px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 32, 35);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export default function Cothu3D(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef(props);
  live.current = props;
  const api = useRef<{ sync: () => void } | null>(null);

  useEffect(() => holdPause3d(), []);

  useEffect(() => {
    const el = host.current!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#a9d8f0");
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    scene.add(new THREE.HemisphereLight("#fffbe8", "#4a6a2a", 1.6));
    const sun = new THREE.DirectionalLight("#fff2d0", 2.2);
    sun.position.set(5, 12, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
    scene.add(sun);

    // Mọi geometry/material/texture đi qua keep() để dispose một lượt khi rời 3D
    const disposables: { dispose(): void }[] = [];
    const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);
    const mat = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) => keep(new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra }));
    const geo = {
      box: keep(new THREE.BoxGeometry(1, 1, 1)),
      sph: keep(new THREE.SphereGeometry(0.5, 20, 14)),
      cone: keep(new THREE.ConeGeometry(0.5, 1, 12)),
      cyl: keep(new THREE.CylinderGeometry(0.5, 0.5, 1, 16)),
      rock: keep(new THREE.DodecahedronGeometry(0.5, 0)),
      ring: keep(new THREE.TorusGeometry(0.38, 0.035, 8, 32)),
      dot: keep(new THREE.CircleGeometry(0.13, 24)),
      hit: keep(new THREE.RingGeometry(0.34, 0.44, 32)),
      plane: keep(new THREE.PlaneGeometry(1, 1)),
    };
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, s: [number, number, number], p: [number, number, number], shadow = true) => {
      const o = new THREE.Mesh(g, m);
      o.scale.set(...s);
      o.position.set(...p);
      o.castShadow = shadow;
      o.receiveShadow = true;
      return o;
    };

    const { terrain } = live.current;
    const W = terrain[0]!.length, H = terrain.length;
    const cells = terrain.join("");
    const at = (i: number) => new THREE.Vector3((i % W) - (W - 1) / 2, 0, Math.floor(i / W) - (H - 1) / 2);

    // Nhóm bàn xoay 180° khi lật; thú bên trong xoay ngược lại để luôn nhìn về camera
    const world = new THREE.Group();
    scene.add(world);

    // ── Bàn rừng ──
    const noise = keep(noiseTexture());
    const grassA = mat("#8fcf5c", { map: noise }), grassB = mat("#7dbf4e", { map: noise });
    const dirt = mat("#8a5a2b"), wood = mat("#a8743a"), stone = mat("#b9b3a6"), rope = mat("#d8b878");
    const water = mat("#4fb3e0", { transparent: true, opacity: 0.85, roughness: 0.15, metalness: 0.1 });
    world.add(mesh(geo.box, dirt, [W + 0.6, 0.6, H + 0.6], [0, -0.35, 0]));
    const tiles: THREE.Mesh[] = [];
    const waters: THREE.Mesh[] = [];
    const flags: THREE.Mesh[] = [];
    const riverRows = new Set<number>();
    for (let i = 0; i < cells.length; i++) if (cells[i] === "~") riverRows.add(Math.floor(i / W));
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]!, p = at(i), r = Math.floor(i / W);
      const river = c === "~";
      const t = mesh(geo.box, river ? dirt : (r + (i % W)) % 2 ? grassA : grassB, [TILE, river ? 0.05 : 0.2, TILE], [p.x, river ? -0.12 : -0.05, p.z], false);
      t.userData.i = i;
      world.add(t);
      tiles.push(t);
      if (river) {
        const w = mesh(geo.box, water, [1, 0.08, 1], [p.x, -0.05, p.z], false);
        w.userData.i = i;
        world.add(w);
        waters.push(w);
        tiles.push(w);
      } else if (riverRows.has(r) && i % W === (W - 1) / 2) {
        // Cột đất giữa sông thành cầu gỗ: 3 tấm ván ngang
        for (const dz of [-0.3, 0, 0.3]) world.add(mesh(geo.box, wood, [0.9, 0.05, 0.24], [p.x, 0.08, p.z + dz]));
      } else if (c === "a" || c === "b") {
        // Bẫy: 5 chông gỗ + vòng dây thừng
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          world.add(mesh(geo.cone, wood, [0.1, 0.28, 0.1], [p.x + Math.cos(a) * 0.28, 0.19, p.z + Math.sin(a) * 0.28]));
        }
        const ring = mesh(geo.ring, rope, [1, 1, 1], [p.x, 0.07, p.z], false);
        ring.rotation.x = -Math.PI / 2;
        world.add(ring);
      } else if (c === "A" || c === "B") {
        world.add(mesh(geo.cyl, stone, [0.86, 0.1, 0.86], [p.x, 0.1, p.z]));
        const s = c === "A" ? 0 : 1;
        world.add(mesh(geo.cyl, wood, [0.05, 1.1, 0.05], [p.x + 0.36, 0.6, p.z - 0.36]));
        const flag = mesh(geo.plane, keep(new THREE.MeshStandardMaterial({ color: SIDE[s], side: THREE.DoubleSide })), [0.4, 0.26, 1], [p.x + 0.56, 1.0, p.z - 0.36]);
        flags.push(flag);
        world.add(flag);
      } else if ((i * 7) % 5 === 0) {
        // Cụm cỏ/hoa nhỏ ở vài ô đất
        world.add(mesh(geo.cone, grassB, [0.08, 0.16, 0.08], [p.x - 0.33, 0.13, p.z + 0.3], false));
        world.add(mesh(geo.sph, mat(i % 2 ? "#ffd84a" : "#ff8fb1"), [0.07, 0.07, 0.07], [p.x + 0.32, 0.1, p.z - 0.32], false));
      }
    }
    // Rìa ngoài: bụi cây, cây cọ, đá cố định theo seed
    const rnd = seeded(42);
    const leaf = mat("#4f9a3a"), trunk = mat("#7a5430"), rockM = mat("#9a968c");
    for (let k = 0; k < 22; k++) {
      const side = k % 4;
      const u = rnd() * 2 - 1;
      const x = side < 2 ? u * (W / 2 + 0.6) : (side === 2 ? -1 : 1) * (W / 2 + 0.9 + rnd() * 0.8);
      const z = side >= 2 ? u * (H / 2 + 0.6) : (side === 0 ? -1 : 1) * (H / 2 + 0.9 + rnd() * 0.8);
      const kind = rnd();
      if (kind < 0.4) world.add(mesh(geo.sph, leaf, [0.7, 0.5, 0.7], [x, -0.05, z]));
      else if (kind < 0.7) {
        world.add(mesh(geo.cyl, trunk, [0.12, 1.4, 0.12], [x, 0.4, z]));
        for (let f = 0; f < 4; f++) {
          const fr = mesh(geo.sph, leaf, [0.9, 0.12, 0.3], [x + Math.cos(f * 1.57) * 0.35, 1.1, z + Math.sin(f * 1.57) * 0.35]);
          fr.rotation.y = -f * 1.57;
          world.add(fr);
        }
      } else world.add(mesh(geo.rock, rockM, [0.5, 0.35, 0.45], [x, -0.1, z]));
    }

    // ── Thú chibi theo bậc ──
    const furs = ["", "#9a9aa4", "#f0a85a", "#c79a6a", "#7d7f88", "#e8c25a", "#f08a2a", "#e8b450", "#9aa2ae"];
    const fur = furs.map((c) => (c ? mat(c) : null));
    const black = mat("#222"), white = mat("#fff"), pink = mat("#ffb0b8"), brown = mat("#6a3a1a"), mane = mat("#a8621e");
    const shirt = SIDE.map((c) => mat(c));
    const rankTex = new Map<string, THREE.SpriteMaterial>();
    const rankMat = (txt: string, color: string) => {
      const k = txt + color;
      if (!rankTex.has(k)) rankTex.set(k, keep(new THREE.SpriteMaterial({ map: keep(rankTexture(txt, color)), depthTest: false })));
      return rankTex.get(k)!;
    };
    const makeAnimal = (piece: number, cell: string) => {
      const rank = Math.abs(piece), s = piece > 0 ? 0 : 1;
      const g = new THREE.Group();
      const body = new THREE.Group();
      g.add(body);
      const sz = 1.02 + rank * 0.04;
      body.scale.setScalar(sz);
      const f = fur[rank]!;
      const add = (gm: THREE.BufferGeometry, m: THREE.Material, sc: [number, number, number], p: [number, number, number]) => {
        const o = mesh(gm, m, sc, p);
        body.add(o);
        return o;
      };
      add(geo.sph, shirt[s]!, [0.5, 0.48, 0.42], [0, 0.28, 0]); // thân mặc áo phe
      add(geo.sph, f, [0.5, 0.46, 0.46], [0, 0.7, 0.02]); // đầu to kiểu chibi
      for (const x of [-0.1, 0.1]) add(geo.sph, black, [0.07, 0.08, 0.05], [x, 0.74, 0.23]);
      add(geo.sph, black, [0.06, 0.04, 0.04], [0, 0.66, 0.25]);
      const ears = (gm: THREE.BufferGeometry, m: THREE.Material, sc: [number, number, number], y: number, x: number, tilt = 0) => {
        for (const sx of [-1, 1]) add(gm, m, sc, [sx * x, y, 0]).rotation.z = -sx * tilt;
      };
      switch (rank) {
        case 1: // Chuột tai to
          ears(geo.sph, pink, [0.26, 0.26, 0.06], 0.95, 0.2);
          break;
        case 2: // Mèo tai nhọn + ria
          ears(geo.cone, f, [0.14, 0.2, 0.1], 0.96, 0.15, 0.2);
          for (const sx of [-1, 1]) for (const dy of [0, 0.03]) add(geo.box, white, [0.22, 0.008, 0.008], [sx * 0.17, 0.65 + dy, 0.22]);
          break;
        case 3: // Chó tai cụp
          ears(geo.sph, brown, [0.1, 0.24, 0.08], 0.72, 0.25, -0.3);
          break;
        case 4: // Sói mõm dài
          ears(geo.cone, f, [0.13, 0.2, 0.1], 0.96, 0.15);
          add(geo.sph, f, [0.18, 0.15, 0.3], [0, 0.64, 0.24]);
          add(geo.sph, black, [0.06, 0.05, 0.05], [0, 0.67, 0.38]);
          break;
        case 5: // Báo chấm nâu
          ears(geo.sph, f, [0.11, 0.11, 0.05], 0.93, 0.17);
          for (const [x, y] of [[-0.12, 0.86], [0.14, 0.82], [0.2, 0.68], [-0.2, 0.64]]) add(geo.sph, brown, [0.06, 0.06, 0.03], [x!, y!, 0.21]);
          break;
        case 6: // Hổ vằn trán
          ears(geo.sph, f, [0.12, 0.12, 0.05], 0.93, 0.17);
          for (const dx of [-0.08, 0, 0.08]) add(geo.box, black, [0.025, 0.1, 0.02], [dx, 0.87, 0.21]);
          break;
        case 7: // Sư tử bờm tròn
          add(geo.sph, mane, [0.72, 0.7, 0.3], [0, 0.7, -0.06]);
          break;
        case 8: {
          // Voi: tai to, vòi cong (TubeGeometry) + ngà
          ears(geo.sph, f, [0.3, 0.32, 0.06], 0.72, 0.3);
          const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.66, 0.2), new THREE.Vector3(0, 0.5, 0.34), new THREE.Vector3(0, 0.34, 0.36), new THREE.Vector3(0, 0.3, 0.46)]);
          add(keep(new THREE.TubeGeometry(curve, 16, 0.055, 8, false)), f, [1, 1, 1], [0, 0, 0]);
          for (const sx of [-1, 1]) add(geo.cone, white, [0.04, 0.16, 0.04], [sx * 0.1, 0.52, 0.26]).rotation.x = 2.4;
          break;
        }
      }
      const weak = isWeak(piece, cell);
      const badge = new THREE.Sprite(rankMat(weak ? "0" : String(rank), weak ? "#888" : SIDE[s]));
      badge.scale.setScalar(0.3);
      badge.position.set(0.3, 1.1 * sz, 0);
      badge.renderOrder = 10;
      g.add(badge);
      g.userData = { piece, cell, weak };
      // Mắc bẫy: thú giảm màu (làm mờ cả nhóm)
      if (weak) body.traverse((o) => o instanceof THREE.Mesh && (o.material = (o.material as THREE.MeshStandardMaterial).clone(), keep(o.material as THREE.Material), (o.material as THREE.MeshStandardMaterial).color.lerp(new THREE.Color("#888"), 0.8)));
      return g;
    };

    // ── Đánh dấu: vòng chọn, chấm đi, vòng ăn, ô vừa đi ──
    const selRing = mesh(geo.ring, mat("#ffd23a", { emissive: "#ffb000", emissiveIntensity: 0.6 }), [1.1, 1.1, 1.1], [0, 0.12, 0], false);
    selRing.rotation.x = -Math.PI / 2;
    selRing.visible = false;
    world.add(selRing);
    const dotM = keep(new THREE.MeshBasicMaterial({ color: "#fff", transparent: true, opacity: 0.9, depthTest: false }));
    const hitM = keep(new THREE.MeshBasicMaterial({ color: "#e0432f", transparent: true, opacity: 0.95, depthTest: false, side: THREE.DoubleSide }));
    const lastM = keep(new THREE.MeshBasicMaterial({ color: "#ffe27a", transparent: true, opacity: 0.45, depthWrite: false }));
    const marks: THREE.Mesh[] = [];
    const lastTiles = [0, 1].map(() => {
      const m = mesh(geo.plane, lastM, [TILE, TILE, 1], [0, 0.06, 0], false);
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      world.add(m);
      return m;
    });

    // ── Vòng lặp: 60fps khi có tween, ~30fps lúc đứng yên ──
    interface Tween { t0: number; dur: number; step: (k: number) => void }
    const tweens: Tween[] = [];
    let raf = 0, lastDraw = 0;
    const idle = () => !reduce && !document.hidden;
    const frame = (t: number) => {
      raf = 0;
      for (let i = tweens.length - 1; i >= 0; i--) {
        const tw = tweens[i]!;
        const k = Math.min(1, (t - tw.t0) / tw.dur);
        tw.step(k);
        if (k >= 1) tweens.splice(i, 1);
      }
      const busy = tweens.length > 0;
      if (busy || t - lastDraw > 32) {
        lastDraw = t;
        if (!reduce) {
          const s = t / 1000;
          waters.forEach((w, i) => (w.position.y = -0.05 + Math.sin(s * 2 + i) * 0.012));
          flags.forEach((f, i) => (f.rotation.y = Math.sin(s * 4 + i) * 0.35));
          const sg = pieces.get(live.current.sel ?? -1);
          if (sg) sg.children[0]!.position.y = Math.abs(Math.sin(s * 5)) * 0.12;
        }
        renderer.render(scene, camera);
      }
      if (busy || idle()) raf = requestAnimationFrame(frame);
    };
    const invalidate = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const onVis = () => !document.hidden && invalidate();
    document.addEventListener("visibilitychange", onVis);

    const pieces = new Map<number, THREE.Group>();
    let prevBoard: readonly number[] | null = null;
    const place = (g: THREE.Group, i: number) => {
      g.position.copy(at(i));
      g.userData.i = i;
      g.traverse((o) => (o.userData.i = i));
    };
    const drop = (g: THREE.Group) => {
      world.remove(g);
    };
    const poof = (p: THREE.Vector3) => {
      if (reduce) return;
      const smoke = keep(new THREE.MeshBasicMaterial({ color: "#fff", transparent: true }));
      const puffs = Array.from({ length: 9 }, (_, k) => {
        const m = mesh(geo.sph, smoke, [0.2, 0.2, 0.2], [p.x, 0.4, p.z], false);
        m.userData.v = new THREE.Vector3(Math.cos(k * 0.7), 0.8, Math.sin(k * 0.7)).multiplyScalar(0.7);
        world.add(m);
        return m;
      });
      tweens.push({
        t0: performance.now(), dur: 500,
        step: (k) => {
          smoke.opacity = 1 - k;
          puffs.forEach((m) => {
            m.position.set(p.x + m.userData.v.x * k, 0.4 + m.userData.v.y * k, p.z + m.userData.v.z * k);
            m.scale.setScalar(0.2 + k * 0.25);
          });
          if (k >= 1) puffs.forEach((m) => world.remove(m));
        },
      });
    };

    const sync = () => {
      const { board, flip, sel, targets, movable, last } = live.current;
      world.rotation.y = flip ? Math.PI : 0;
      const face = flip ? Math.PI : 0;
      // Nước vừa đi: thú trượt cong (nhảy sông bay cao), con bị ăn xoay nhỏ + bung khói
      const m = prevBoard && prevBoard !== board ? diffMove(prevBoard, board) : null;
      if (m && pieces.has(m.from)) {
        const mover = pieces.get(m.from)!;
        pieces.delete(m.from);
        const victim = pieces.get(m.to);
        if (victim) {
          pieces.delete(m.to);
          const vp = victim.position.clone();
          if (reduce) drop(victim);
          else
            tweens.push({ t0: performance.now(), dur: 320, step: (k) => {
              victim.rotation.y = face + k * 6;
              victim.scale.setScalar(1 - k);
              if (k >= 1) (drop(victim), poof(vp));
            } });
        }
        const a = at(m.from), b = at(m.to);
        const jump = a.distanceTo(b) > 1.5;
        place(mover, m.to);
        pieces.set(m.to, mover);
        if (!reduce) {
          const h = jump ? 0.9 : 0.28;
          mover.position.copy(a);
          tweens.push({ t0: performance.now(), dur: jump ? 750 : 300, step: (k) => {
            const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
            mover.position.lerpVectors(a, b, e);
            mover.position.y = Math.sin(Math.PI * k) * h;
          } });
        }
      }
      prevBoard = board;
      // Đồng bộ phần còn lại: dựng lại thú lệch quân/ô (đổi trạng thái bẫy đổi luôn huy hiệu)
      for (const [i, g] of pieces) if (board[i] !== g.userData.piece || cells[i] !== g.userData.cell) (drop(g), pieces.delete(i));
      board.forEach((p, i) => {
        if (!p || pieces.has(i)) return;
        const g = makeAnimal(p, cells[i]!);
        place(g, i);
        world.add(g);
        pieces.set(i, g);
      });
      for (const [i, g] of pieces) {
        g.rotation.y = face;
        // Thú đi được của mình nhỉnh hơn một chút cho dễ nhận ra
        g.scale.setScalar(movable.has(i) && sel !== i ? 1.04 : 1);
        if (sel !== i) g.children[0]!.position.y = 0;
      }
      selRing.visible = sel !== null && pieces.has(sel);
      if (selRing.visible) selRing.position.set(at(sel!).x, 0.12, at(sel!).z);
      // Ô đích vẽ nổi (depthTest false) để thú đứng trước không che
      marks.forEach((mk) => world.remove(mk));
      marks.length = 0;
      for (const i of targets) {
        const p = at(i);
        const mk = new THREE.Mesh(board[i] ? geo.hit : geo.dot, board[i] ? hitM : dotM);
        mk.rotation.x = -Math.PI / 2;
        mk.position.set(p.x, 0.15, p.z);
        mk.renderOrder = 20;
        mk.userData.i = i;
        marks.push(mk);
        world.add(mk);
      }
      lastTiles.forEach((t, k) => {
        const i = last ? (k ? last.to : last.from) : -1;
        t.visible = i >= 0;
        if (i >= 0) t.position.set(at(i).x, 0.06, at(i).z);
      });
      invalidate();
    };
    api.current = { sync };

    // Chạm: ưu tiên ô đích hợp lệ trong danh sách trúng, để thú cao đứng trước không che ô phía sau
    const ray = new THREE.Raycaster();
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) return;
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const hits = ray.intersectObjects([...tiles, ...marks, ...pieces.values()], true).filter((h) => typeof h.object.userData.i === "number");
      const { targets } = live.current;
      const h = hits.find((x) => targets.has(x.object.userData.i)) ?? hits[0];
      if (h) live.current.onPick(h.object.userData.i);
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);

    // Camera nghiêng cố định, lùi xa khi khung hẹp để thấy trọn bàn 7×9
    const dir = new THREE.Vector3(0, 1, 0.6).normalize();
    const fit = () => {
      const w = el.clientWidth, h = el.clientHeight;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      // Lùi đủ xa để bề ngang bàn (+ viền) luôn lọt khung; khung rộng thì giữ theo chiều dọc
      const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      camera.position.copy(dir).multiplyScalar(Math.max(4.4 / (half * camera.aspect), 6.2 / half));
      camera.lookAt(0, 0, 0.2);
      invalidate();
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    fit();
    sync();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      renderer.domElement.remove();
      api.current = null;
    };
    // Dựng cảnh một lần; thay đổi sau đó đi qua sync()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    api.current?.sync();
  }, [props.board, props.flip, props.sel, props.targets, props.movable, props.last]);

  return <div ref={host} className="ct-3d" aria-label="Bàn Cờ Thú 3D – chạm vào thú rồi chạm ô đích" />;
}
