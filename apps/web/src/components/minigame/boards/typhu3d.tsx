"use client";

// Bàn Cờ Tỷ Phú 3D procedural (0 file .glb), lazy-load từ typhu.tsx. Chỉ đọc view và gọi onPickTile;
// luật, tiền, vị trí vẫn do server quyết định.
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { holdPause3d } from "../../../lib/pause-3d";
import { sfx } from "../../../lib/minigame-sfx";
import { TOKEN, type TyPhuView } from "./typhu";
import { H, L, PLAZA_DECKS, TD, TILE_H, cardTexture, cellInfo, drawTile, local, plazaTexture } from "./typhu3d-tiles";
import { buildCity } from "./typhu3d-city";
import { createDice } from "./dice-three";

export type Quality = "low" | "med" | "high";
export type CamMode = "board" | "follow" | "top";
export type Theme = "day" | "dusk" | "night";

interface Props {
  view: TyPhuView;
  quality: Quality;
  cam: CamMode;
  theme: Theme;
  travelPick: boolean;
  rollMs: number;
  onPickTile: (i: number) => void;
}

const QUALITY = {
  low: { aa: false, dpr: 1.25, shadow: false, tex: 256, city: 0 },
  med: { aa: true, dpr: 2, shadow: false, tex: 384, city: 1 },
  high: { aa: true, dpr: 2, shadow: true, tex: 512, city: 1 },
} as const;
// Cường độ đèn theo theme: [hemi, sun, fill, tâm bàn, trụ đèn, còi tù, sao]
const THEME: Record<Theme, { sky: [string, string]; fog: string; sun: string; i: number[] }> = {
  day: { sky: ["#4fa3e8", "#cdeeff"], fog: "#cdeeff", sun: "#fff1d6", i: [1.05, 2.2, 0.2, 0, 0, 0, 0] },
  dusk: { sky: ["#4b4d9a", "#ffad7a"], fog: "#ffad7a", sun: "#ffb070", i: [0.9, 1.9, 0.25, 4, 3, 0, 0] },
  night: { sky: ["#060b24", "#26306a"], fog: "#26306a", sun: "#8fa3ff", i: [0.42, 0.35, 0.25, 10, 8, 6, 1] },
};
/** Quân chibi procedural: đế màu phe, thân nón cụt, đầu tròn có mắt + má, mũ khác nhau theo ghế. */
function makeChibiPawn(color: string, index: number) {
  const g = new THREE.Group();
  const std = (c: string, p: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, ...p });
  const team = std(color);
  const skin = std("#ffdcb8");
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };
  add(new THREE.CylinderGeometry(0.2, 0.22, 0.04, 24), team, 0, 0.02, 0);
  add(new THREE.CylinderGeometry(0.1, 0.16, 0.26, 16), team, 0, 0.17, 0);
  add(new THREE.SphereGeometry(0.16, 20, 14), skin, 0, 0.44, 0);
  const eye = new THREE.SphereGeometry(0.022, 8, 6), black = std("#1d1d1d");
  add(eye, black, -0.055, 0.46, 0.145);
  add(eye, black, 0.055, 0.46, 0.145);
  const cheek = new THREE.SphereGeometry(0.028, 8, 6), pink = std("#ff8fa3");
  add(cheek, pink, -0.095, 0.41, 0.125).scale.set(1, 0.6, 0.5);
  add(cheek, pink, 0.095, 0.41, 0.125).scale.set(1, 0.6, 0.5);
  // Mũ phân biệt ghế: nón lá, mũ lưỡi trai, tóc búi, vương miện, mũ len, nơ
  switch (index % 6) {
    case 0: add(new THREE.ConeGeometry(0.28, 0.16, 24), std("#f1d48a"), 0, 0.62, 0); break;
    case 1: {
      add(new THREE.SphereGeometry(0.165, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), team, 0, 0.5, 0);
      add(new THREE.BoxGeometry(0.2, 0.02, 0.14), team, 0, 0.51, 0.16);
      break;
    }
    case 2: {
      add(new THREE.SphereGeometry(0.168, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.2), std("#3b2418"), 0, 0.47, -0.01);
      add(new THREE.SphereGeometry(0.07, 12, 8), std("#3b2418"), 0, 0.64, -0.06);
      break;
    }
    case 3: {
      const gold = std("#ffd54a", { metalness: 0.6, roughness: 0.3 });
      add(new THREE.CylinderGeometry(0.11, 0.11, 0.07, 12, 1, true), gold, 0, 0.6, 0);
      for (let k = 0; k < 5; k++) add(new THREE.ConeGeometry(0.025, 0.06, 4), gold, Math.cos((k / 5) * Math.PI * 2) * 0.1, 0.66, Math.sin((k / 5) * Math.PI * 2) * 0.1);
      break;
    }
    case 4: {
      add(new THREE.SphereGeometry(0.17, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), team, 0, 0.49, 0);
      add(new THREE.SphereGeometry(0.05, 10, 8), std("#ffffff"), 0, 0.67, 0);
      break;
    }
    default: {
      const bow = std(color);
      add(new THREE.ConeGeometry(0.06, 0.1, 8), bow, -0.06, 0.6, 0).rotation.z = Math.PI / 2;
      add(new THREE.ConeGeometry(0.06, 0.1, 8), bow, 0.06, 0.6, 0).rotation.z = -Math.PI / 2;
    }
  }
  const ring = add(new THREE.TorusGeometry(0.22, 0.022, 6, 28), std(color, { emissive: color, emissiveIntensity: 0.7 }), 0, 0.03, 0);
  ring.rotation.x = -Math.PI / 2;
  return g;
}

interface Tween { t0: number; dur: number; step: (k: number) => void; done?: () => void }
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function TyPhu3D(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef(props);
  live.current = props;
  const api = useRef<{ sync: (v: TyPhuView, prev: TyPhuView | null) => void; cam: () => void; theme: () => void } | null>(null);
  const prevView = useRef<TyPhuView | null>(null);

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
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    el.appendChild(renderer.domElement);
    // Dùng anisotropy tối đa của GPU để chữ trên ô nằm nghiêng luôn sắc nét
    const aniso = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog("#cfe6f5", 40, 110);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 300);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    controls.enableDamping = true;
    controls.minDistance = 6;
    controls.maxDistance = 60;
    controls.maxPolarAngle = Math.PI * 0.45;
    const mat = (color: string, p: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...p });

    // Bầu trời gradient (vertexColors) + 400 sao khi đêm
    const skyGeo = new THREE.SphereGeometry(120, 24, 12);
    skyGeo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(skyGeo.attributes.position!.count * 3), 3));
    const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
    const starPos = new Float32Array(400 * 3);
    for (let k = 0; k < 400; k++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(110);
      v.y = Math.abs(v.y) + 8;
      starPos.set([v.x, v.y, v.z], k * 3);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: "#fff", size: 0.6, fog: false }));
    scene.add(sky, stars);

    // Dựng sẵn mọi đèn; theme chỉ đổi intensity
    const hemi = new THREE.HemisphereLight("#fffaf0", "#5f7a45", 1.5);
    const sun = new THREE.DirectionalLight("#fff3d6", 2.4);
    sun.position.set(10, 18, 12);
    sun.castShadow = Q.shadow;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, far: 60 });
    const fill = new THREE.DirectionalLight("#cfe0ff", 0.5);
    fill.position.set(-10, 8, -6);
    const center = new THREE.PointLight("#ffd79a", 0, 14);
    center.position.set(0, 3, 0);
    const lamps = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => {
      const l = new THREE.PointLight("#ffcf7a", 0, 8);
      l.position.set(sx! * (H + 0.6), 2, sz! * (H + 0.6));
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2, 6), mat("#333"));
      pole.position.set(l.position.x, 0.9, l.position.z);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), mat("#fff1c0", { emissive: "#ffcf7a", emissiveIntensity: 0 }));
      bulb.position.copy(l.position);
      scene.add(l, pole, bulb);
      return { l, bulb };
    });
    const jailPos = local(10);
    const sirens = ["#ff3030", "#3070ff"].map((c, k) => {
      const l = new THREE.PointLight(c, 0, 4);
      l.position.set(jailPos.x + (k ? 0.5 : -0.5), 1, jailPos.z);
      scene.add(l);
      return l;
    });
    scene.add(hemi, sun, sun.target, fill, center);

    // Phông nền phố (ẩn ở mức Thấp)
    const city = buildCity(!!Q.city);
    scene.add(city.group);

    // Đế bàn xanh viền vàng + quảng trường giữa
    const baseTop = mat("#2a9a5e"), baseEdge = mat("#1f7a4a");
    const base = new THREE.Mesh(new THREE.BoxGeometry(L + 0.5, 0.42, L + 0.5), [baseEdge, baseEdge, baseTop, baseEdge, baseEdge, baseEdge]);
    base.position.y = -0.21;
    const rim = new THREE.Mesh(new THREE.BoxGeometry(L + 0.8, 0.22, L + 0.8), mat("#ffd54a", { metalness: 0.4, roughness: 0.35 }));
    rim.position.y = -0.36;
    const PL = L - 2 * TD - 0.1;
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(PL, PL), mat("#fff", { map: plazaTexture(aniso), roughness: 0.9 }));
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.y = 0.005;
    base.receiveShadow = plaza.receiveShadow = true;
    scene.add(rim, base, plaza);

    // 2 chồng thẻ Cơ Hội / Khí Vận, mỗi chồng 6 tấm xếp lệch gọn trong khung nét đứt
    const cardGeo = new THREE.BoxGeometry(1.5, 0.03, 1.0);
    const decks = (["tin", "quy"] as const).map((d) => {
      const g = new THREE.Group();
      const edge = mat(d === "tin" ? "#c62828" : "#e0a800");
      const face = mat("#fff", { map: cardTexture(d, aniso) });
      const m = [edge, edge, face, edge, edge, edge];
      for (let n = 0; n < 6; n++) {
        const c = new THREE.Mesh(cardGeo, m);
        c.position.set((n % 2) * 0.03, 0.02 + n * 0.035, (n % 3) * 0.02);
        c.rotation.y = (n - 3) * 0.02;
        c.castShadow = true;
        g.add(c);
      }
      const [ux, uy] = PLAZA_DECKS[d];
      g.position.set((ux / 1024 - 0.5) * PL, 0, (uy / 1024 - 0.5) * PL);
      g.rotation.y = Math.PI / 4;
      scene.add(g);
      return g;
    });

    // 40 ô: hộp có mặt trên là CanvasTexture, cache theo trạng thái
    const side = mat("#efe2c4");
    const tileMesh: THREE.Mesh[] = [];
    const tileKey: string[] = [];
    for (let i = 0; i < 40; i++) {
      const c = cellInfo(i);
      const top = mat("#fff", { roughness: 0.9 });
      const m = new THREE.Mesh(new THREE.BoxGeometry(c.w - 0.07, TILE_H, c.d - 0.07), [side, side, top, side, side, side]);
      m.position.copy(local(i)).setY(TILE_H / 2);
      m.rotation.y = c.yaw;
      m.receiveShadow = true;
      m.userData.i = i;
      tileMesh.push(m);
      tileKey.push("");
      scene.add(m);
    }
    const topMat = (i: number) => (tileMesh[i]!.material as THREE.MeshStandardMaterial[])[2]!;

    // Công trình theo ô: cờ / nhà / khách sạn / landmark — dựng lại chỉ ô đổi
    const builds: (THREE.Group | null)[] = Array(40).fill(null);
    const buildKey: string[] = Array(40).fill("");
    const cream = mat("#f5ecd6");
    const glass = mat("#9fd3ff", { metalness: 0.3, roughness: 0.15, transparent: true, opacity: 0.85 });
    const goldM = mat("#e8b23a", { metalness: 0.8, roughness: 0.25, emissive: "#6a4a00", emissiveIntensity: 0.3 });
    const flags: THREE.Mesh[] = [];
    const starsLm: THREE.Mesh[] = [];
    const makeBuild = (i: number, owner: number, houses: number, landmark: boolean) => {
      const g = new THREE.Group();
      const own = mat(TOKEN[owner]!);
      if (houses === 0) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 5), mat("#555"));
        pole.position.y = 0.25;
        own.side = THREE.DoubleSide;
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.16), own);
        flag.position.set(0.13, 0.42, 0);
        flags.push(flag);
        g.add(pole, flag);
      } else if (houses < 5) {
        for (let k = 0; k < houses; k++) {
          const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.16), cream);
          const roof = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.12, 4), own);
          const u = (k - (houses - 1) / 2) * 0.22;
          body.position.set(u, 0.07, 0);
          roof.position.set(u, 0.2, 0);
          roof.rotation.y = Math.PI / 4;
          body.castShadow = roof.castShadow = true;
          g.add(body, roof);
        }
      } else if (!landmark) {
        const hotel = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.34, 0.28), own);
        hotel.position.y = 0.17;
        hotel.castShadow = true;
        g.add(hotel);
      } else {
        // Landmark 3 tầng kính thu nhỏ dần + chóp vàng + sao xoay
        [0.26, 0.21, 0.16].forEach((r, k) => {
          const t = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r, 0.22, 4), k % 2 ? own : glass);
          t.position.y = 0.11 + k * 0.22;
          t.rotation.y = Math.PI / 4;
          t.castShadow = true;
          g.add(t);
        });
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 4), goldM);
        spire.position.y = 0.81;
        const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.08), goldM);
        st.position.y = 1.05;
        starsLm.push(st);
        g.add(spire, st);
      }
      // Đặt ở dải màu phía trong ô
      g.position.copy(local(i, 0, -TD / 2 + 0.28)).setY(TILE_H);
      g.rotation.y = cellInfo(i).yaw;
      return g;
    };
    const freeObj = (o: THREE.Object3D) => {
      o.traverse((x) => {
        const m = x as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        // Vật liệu dùng chung (kem, kính, vàng) giữ lại; chỉ huỷ vật liệu riêng của công trình
        const mm = m.material as THREE.Material;
        if (mm !== cream && mm !== glass && mm !== goldM) mm.dispose();
      });
      const gone = (f: THREE.Object3D) => !!o.getObjectById(f.id);
      flags.splice(0, flags.length, ...flags.filter((f) => !gone(f)));
      starsLm.splice(0, starsLm.length, ...starsLm.filter((f) => !gone(f)));
    };

    const tokens = TOKEN.map((c, k) => {
      const g = makeChibiPawn(c, k);
      g.visible = false;
      scene.add(g);
      return g;
    });
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.24, 4), mat("#ffd34d", { emissive: "#ffb000", emissiveIntensity: 0.6 }));
    arrow.rotation.x = Math.PI;
    scene.add(arrow);

    // Vòng sáng đánh dấu ô vừa dừng (không dựng cột sáng dọc để khỏi che chữ các ô phía sau)
    const beacon = new THREE.Group();
    const bRing = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.48, 32), new THREE.MeshBasicMaterial({ color: "#ffe066", transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    bRing.rotation.x = -Math.PI / 2;
    bRing.position.y = TILE_H + 0.025;
    beacon.add(bRing);
    beacon.visible = false;
    scene.add(beacon);

    // Xúc xắc 3D bo tròn ném vào sân giữa
    const dice = createDice(scene, { size: 0.5, max: 2, reduce, castShadow: Q.shadow });

    // ── Hoạt ảnh ──
    const tweens: Tween[] = [];
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const moving = new Set<number>();
    const walkGen = Array(TOKEN.length).fill(0) as number[];
    const now = () => performance.now();
    let lastActive = now();
    let lastUserCam = 0;
    const delay = (ms: number, fn: () => void) => {
      if (reduce || ms <= 0) { fn(); return; }
      const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
      timers.add(id);
    };
    const tween = (dur: number, step: (k: number) => void, done?: () => void) => {
      const tw = { t0: now(), dur: reduce ? 0 : dur, step, done };
      tweens.push(tw);
      return tw;
    };
    let shakeAmt = 0;
    const pulse = (i: number) => {
      const m = topMat(i);
      m.emissive.set("#ffe066");
      tween(300, (k) => (m.emissiveIntensity = 0.6 * (1 - k)));
    };
    // Xếp quân theo ô lưới cố định để 2–6 quân không dính chùm; ô tù tách trong song sắt / vành ngoài
    const SLOTS: [number, number][] = [[-0.22, 0.2], [0.22, 0.2], [-0.22, 0.52], [0.22, 0.52], [-0.22, -0.12], [0.22, -0.12]];
    const slot = (v: TyPhuView, seat: number) => {
      const p = v.players[seat]!;
      const here = v.players.map((q, k) => (!q.bankrupt && q.pos === p.pos && (p.pos !== 10 || q.jailed === p.jailed) ? k : -1)).filter((k) => k >= 0);
      const [su, sv] = here.length > 1 ? SLOTS[here.indexOf(seat)]! : [0, 0.25];
      if (p.pos === 10) return p.jailed ? local(10, -0.25 + su * 0.6, -0.3 + (sv - 0.2) * 0.6) : local(10, su * 1.4, 0.62);
      return local(p.pos, su, sv);
    };

    const sync = (v: TyPhuView, prev: TyPhuView | null) => {
      lastActive = now();
      const tex = Q.tex;
      // Ô: chỉ vẽ lại ô đổi chủ/nhà/thế chấp
      v.tiles.forEach((st, i) => {
        const key = `${st.owner}|${st.houses}|${st.mortgaged}|${tex}`;
        if (tileKey[i] === key) return;
        tileKey[i] = key;
        const m = topMat(i);
        m.map?.dispose();
        m.map = drawTile(v.board[i]!, st, i, tex, aniso);
        m.needsUpdate = true;
        // Công trình
        const bk = st.owner === null ? "" : `${st.owner}|${st.houses}|${v.rules.landmark}`;
        if (buildKey[i] === bk) return;
        buildKey[i] = bk;
        const old = builds[i];
        if (old) { scene.remove(old); freeObj(old); }
        builds[i] = null;
        if (st.owner === null) return;
        const g = makeBuild(i, st.owner, st.houses, v.rules.landmark);
        builds[i] = g;
        scene.add(g);
        if (prev) {
          // Mọc mới thì nảy lên
          g.scale.setScalar(0.01);
          tween(420, (k) => g.scale.setScalar(Math.max(0.01, 1 + Math.sin(k * Math.PI) * 0.3 * (1 - k) - (1 - k) * (1 - k))));
          sfx.click();
        }
      });
      // Kiểm tra xem lượt này vừa đổ xúc xắc hay không (nếu có thì lăn xúc xắc giữa sân trước rồi mới cho quân chạy)
      const lr = v.lastRoll;
      const rolledNow = !!(lr && prev && (prev.lastRoll?.join() !== lr.join() || (v.rolled && !prev.rolled)));
      if (rolledNow && lr) {
        const from = local(prev.players[prev.turn]?.pos ?? 0).multiplyScalar(0.7).setY(TILE_H);
        dice.roll(lr, from, new THREE.Vector3(0, 0.005, 0.3), (k) => {
          sfx.knock(false, "da");
          if (k === 0) shakeAmt = 0.06;
        });
      }
      // Chờ xúc xắc lăn xong (rollMs) + thêm 550ms dừng hiện số rõ ràng rồi nhân vật mới bắt đầu đi
      const walkDelay = rolledNow ? live.current.rollMs + 550 : 0;
      const line = v.log[v.log.length - 1];
      const cardMatch = prev && line && line !== prev.log[prev.log.length - 1]
        ? /rút (Cơ Hội|Khí Vận|Tin Phố|Quỹ Xóm)/.exec(line)
        : null;
      let cardDelay = walkDelay;
      let delayedBeacon: number | null = null;
      // Quân: nếu vừa đổ xúc xắc thì chờ xúc xắc lăn giữa màn xong mới bắt đầu nhảy từng ô.
      // Nếu dừng ở ô Cơ Hội / Khí Vận / Vào Tù rồi bị đẩy tiếp (midPos !== p.pos), chia 2 chặng:
      // đi từng bước tới ô trung gian → dừng ngắn (lật thẻ) → rồi mới bay tới ô đích cuối.
      v.players.forEach((p, seat) => {
        const g = tokens[seat]!;
        g.visible = !p.bankrupt;
        const to = slot(v, seat);
        const old = prev?.players[seat];
        if (!old || reduce) {
          moving.delete(seat);
          walkGen[seat]!++;
          g.position.copy(to);
          return;
        }
        const rollSteps = rolledNow && lr && seat === prev.turn ? lr[0] + lr[1] : 0;
        const midPos = rollSteps > 0 ? (old.pos + rollSteps) % 40 : p.pos;
        const jumpedAfterRoll = rollSteps > 0 && midPos !== p.pos && !(p.jailed && !old.jailed && midPos !== 30 && !cardMatch);
        if (old.pos === p.pos && !jumpedAfterRoll) {
          if (!moving.has(seat)) g.position.copy(to);
          return;
        }
        const gen = ++walkGen[seat]!;
        moving.add(seat);
        const walkSteps = (fromPos: number, count: number, endVec: THREE.Vector3, onDone: () => void) => {
          let k = 1;
          const next = () => {
            if (walkGen[seat] !== gen) return;
            if (k > count) { onDone(); return; }
            const a = g.position.clone();
            const i = (fromPos + k) % 40;
            const b = k === count ? endVec : local(i, 0, 0.25);
            k++;
            sfx.step();
            tween(310, (t) => {
              if (walkGen[seat] !== gen) return;
              g.position.lerpVectors(a, b, t);
              g.position.y = Math.sin(Math.PI * t) * 0.38;
              const sq = 1 + Math.sin(Math.PI * t) * 0.15;
              g.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
            }, () => {
              if (walkGen[seat] !== gen) return;
              g.scale.setScalar(1);
              pulse(i);
              next();
            });
          };
          next();
        };
        const flyTo = (endVec: THREE.Vector3) => {
          const a = g.position.clone();
          sfx.teleport();
          tween(1000, (t) => {
            if (walkGen[seat] !== gen) return;
            g.position.lerpVectors(a, endVec, t);
            g.position.y = Math.sin(Math.PI * t) * 3;
          }, () => {
            if (walkGen[seat] !== gen) return;
            moving.delete(seat);
            g.position.copy(endVec);
            shakeAmt = 0.12;
          });
        };

        if (jumpedAfterRoll) {
          cardDelay = walkDelay + rollSteps * 310;
          delayedBeacon = midPos;
        }

        delay(walkDelay, () => {
          if (walkGen[seat] !== gen) return;
          if (jumpedAfterRoll) {
            // Chặng 1: đi từng bước đúng số xúc xắc tới ô Cơ Hội / Khí Vận / Vào Tù
            walkSteps(old.pos, rollSteps, local(midPos, 0, 0.25), () => {
              if (walkGen[seat] !== gen) return;
              // Chặng 2: dừng 950ms để người chơi kịp nhìn ô vừa dừng & đọc thẻ rồi mới bay tới ô đích
              delay(950, () => {
                if (walkGen[seat] !== gen) return;
                if (v.landed !== null) beacon.position.copy(local(v.landed));
                flyTo(to);
              });
            });
            return;
          }
          const steps = (p.pos - old.pos + 40) % 40;
          if (steps > 0 && steps <= 12 && !p.jailed) {
            walkSteps(old.pos, steps, to, () => {
              moving.delete(seat);
              g.position.copy(to);
            });
          } else {
            flyTo(to);
          }
        });
      });
      // Camera theo dõi luôn nhắm vào nhân vật đang tới lượt trước (không nhảy thẳng tới ô đích)
      const activePawn = tokens[v.turn];
      if (activePawn) focus.copy(activePawn.position);
      // Rút thẻ: lá trên cùng bay lên lật đúng lúc quân vừa đặt chân tới ô Cơ Hội / Khí Vận
      if (cardMatch) {
        const deck = decks[cardMatch[1] === "Cơ Hội" || cardMatch[1] === "Tin Phố" ? 0 : 1]!;
        const top = deck?.children[5];
        if (top) {
          const y0 = top.position.y;
          delay(cardDelay, () => {
            sfx.card();
            tween(1100, (t) => {
              top.position.y = y0 + Math.sin(Math.PI * t) * 1.6;
              top.rotation.z = t * Math.PI * 2;
            });
          });
        }
      }
      beacon.visible = v.landed !== null;
      if (delayedBeacon !== null) beacon.position.copy(local(delayedBeacon));
      else if (v.landed !== null) beacon.position.copy(local(v.landed));
      if (v.phase.t === "over" && prev?.phase.t !== "over") sfx.win();
      if (!prev && live.current.cam === "follow") moveCam();
    };

    // ── Camera: góc cố định giữ ô Xuất Phát ở góc phải dưới ──
    const focus = new THREE.Vector3();
    let camTween: Tween | null = null;
    const moveCam = () => {
      // Khoảng cách để bàn phủ ~85–90% khung theo cả chiều ngang lẫn dọc
      lastUserCam = 0;
      const vf = THREE.MathUtils.degToRad(camera.fov);
      const hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
      const far = Math.max((L * 0.56) / Math.tan(hf / 2), (L * 0.62) / Math.tan(vf / 2));
      const pol = camera.aspect < 0.8 ? 0.42 : 0.68;
      const mode = live.current.cam;
      const active = tokens[live.current.view.turn];
      const fPos = active?.visible ? active.position : focus;
      const toT = mode === "follow" ? new THREE.Vector3(fPos.x * 0.8, 0.2, fPos.z * 0.8) : new THREE.Vector3(0, 0, 0.6);
      const toP = mode === "top" ? new THREE.Vector3(0, far * 1.05, 0.01)
        : mode === "follow" ? toT.clone().add(new THREE.Vector3(0, 9, 7.5))
        : new THREE.Vector3().setFromSphericalCoords(far, pol, 0).add(toT);
      if (camTween) tweens.splice(tweens.indexOf(camTween), 1);
      const p0 = camera.position.clone(), t0 = controls.target.clone();
      camTween = tween(700, (k) => {
        const e = k * k * (3 - 2 * k);
        camera.position.lerpVectors(p0, toP, e);
        controls.target.lerpVectors(t0, toT, e);
      }, () => (camTween = null));
    };

    const applyTheme = () => {
      const th = THEME[live.current.theme];
      const [top, bot] = th.sky.map((c) => new THREE.Color(c));
      const pos = skyGeo.attributes.position!, col = skyGeo.attributes.color!;
      for (let k = 0; k < pos.count; k++) {
        const c = bot!.clone().lerp(top!, Math.max(0, pos.getY(k) / 120));
        col.setXYZ(k, c.r, c.g, c.b);
      }
      col.needsUpdate = true;
      (scene.fog as THREE.Fog).color.set(th.fog);
      const [ih, is, ifl, ic, il, isr, istar] = th.i as [number, number, number, number, number, number, number];
      hemi.intensity = ih;
      sun.intensity = is;
      sun.color.set(th.sun);
      fill.intensity = ifl;
      center.intensity = ic;
      lamps.forEach(({ l, bulb }) => { l.intensity = il; (bulb.material as THREE.MeshStandardMaterial).emissiveIntensity = il ? 2 : 0; });
      sirens.forEach((s) => (s.userData.max = isr));
      stars.visible = !!istar;
      const n = live.current.theme === "night" ? 2 : live.current.theme === "dusk" ? 1 : 0;
      city.night.forEach(([m, d, ni]) => (m.emissiveIntensity = n === 2 ? ni : n === 1 ? ni * 0.4 : d));
      lastActive = now();
    };
    applyTheme();
    api.current = { sync, cam: moveCam, theme: applyTheme };

    // ── Chạm ô: raycast, kéo > 7px thì không tính ──
    const ray = new THREE.Raycaster();
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; lastActive = now(); };
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) >= 7) return;
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const hit = ray.intersectObjects(tileMesh, false)[0];
      if (hit) live.current.onPickTile(hit.object.userData.i as number);
    };
    const dom = renderer.domElement;
    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("pointerup", onUp);
    dom.addEventListener("contextmenu", (e) => e.preventDefault());
    controls.addEventListener("start", () => { lastUserCam = now(); lastActive = now(); });
    controls.addEventListener("change", () => (lastActive = now()));

    const fit = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (w < 2 || h < 2) return;
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.dpr));
      renderer.setSize(w, h, false);
      dom.style.width = dom.style.height = "100%";
      camera.aspect = w / h;
      camera.fov = camera.aspect < 0.8 ? 50 : camera.aspect < 1.2 ? 44 : 38;
      camera.updateProjectionMatrix();
      moveCam();
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    camera.position.set(0, 15, 12);
    fit();

    let frame = 0;
    let wasTravel = false;
    renderer.setAnimationLoop(() => {
      const t = now();
      // Máy yếu: rảnh > 1.5s thì vẽ 30fps
      if (props.quality !== "high" && !tweens.length && t - lastActive > 1500 && frame++ % 2) return;
      for (let i = tweens.length - 1; i >= 0; i--) {
        const tw = tweens[i]!;
        const k = tw.dur ? Math.min(1, (t - tw.t0) / tw.dur) : 1;
        tw.step(k);
        if (k >= 1) { tweens.splice(i, 1); tw.done?.(); }
      }
      if (dice.tick(t)) lastActive = t;
      if (tweens.length) lastActive = t;
      const v = live.current.view;
      const cur = tokens[v.turn];
      arrow.visible = !!cur?.visible && v.phase.t !== "over";
      if (cur) arrow.position.set(cur.position.x, cur.position.y + 0.8 + (reduce ? 0 : Math.sin(t / 250) * 0.08), cur.position.z);
      // Chế độ Target Cam (follow): bám mượt liên tục theo nhân vật đang tới lượt (kể cả trước lúc đổ và từng bước nhảy)
      if (live.current.cam === "follow" && cur?.visible && !camTween && t - lastUserCam > 2500) {
        const wantT = new THREE.Vector3(cur.position.x * 0.8, 0.2, cur.position.z * 0.8);
        const wantP = wantT.clone().add(new THREE.Vector3(0, 9, 7.5));
        controls.target.lerp(wantT, 0.08);
        camera.position.lerp(wantP, 0.08);
        if (controls.target.distanceToSquared(wantT) > 0.002) lastActive = t;
      }
      if (!reduce) {
        arrow.rotation.y += 0.03;
        flags.forEach((f) => (f.rotation.y = Math.sin(t / 400 + f.id) * 0.3));
        starsLm.forEach((s) => (s.rotation.y += 0.03));
        (bRing.material as THREE.MeshBasicMaterial).opacity = 0.6 + Math.sin(t / 200) * 0.3;
        sirens.forEach((s, k) => (s.intensity = (s.userData.max as number) * (Math.sin(t / 150 + k * Math.PI) > 0 ? 1 : 0)));
        city.tick(t);
      }
      // Phase du lịch: mọi ô nhấp nháy để mời chọn
      const tp = live.current.travelPick;
      if (tp || wasTravel) tileMesh.forEach((_, i) => { const tm = topMat(i); tm.emissive.set("#7fd3ff"); tm.emissiveIntensity = tp ? 0.25 + Math.sin(t / 220) * 0.15 : 0; });
      wasTravel = tp;
      sun.position.copy(controls.target).add(new THREE.Vector3(10, 18, 12));
      sun.target.position.copy(controls.target);
      if (shakeAmt > 0.002) {
        camera.position.x += (Math.random() - 0.5) * shakeAmt;
        shakeAmt *= 0.85;
      }
      controls.update();
      renderer.render(scene, camera);
    });

    if (prevView.current) sync(live.current.view, null);

    return () => {
      timers.forEach((id) => clearTimeout(id));
      timers.clear();
      renderer.setAnimationLoop(null);
      ro.disconnect();
      dice.dispose();
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("pointerup", onUp);
      controls.dispose();
      // Huỷ mọi geometry/material/texture trong cảnh (Set để không huỷ trùng)
      const seen = new Set<{ dispose(): void }>();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) seen.add(m.geometry);
        const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
        mats.forEach((mm) => {
          seen.add(mm);
          Object.values(mm).forEach((x) => x instanceof THREE.Texture && seen.add(x));
        });
        if ((o as THREE.InstancedMesh).isInstancedMesh) seen.add(o as THREE.InstancedMesh);
      });
      seen.forEach((d) => d.dispose());
      renderer.dispose();
      dom.remove();
      api.current = null;
    };
    // Dựng lại cảnh chỉ khi đổi chất lượng
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.quality]);

  useEffect(() => {
    api.current?.sync(props.view, prevView.current);
    prevView.current = props.view;
  }, [props.view]);
  useEffect(() => api.current?.cam(), [props.cam]);
  useEffect(() => api.current?.theme(), [props.theme]);

  return <div ref={host} className="cn3d-canvas tp3d-canvas" aria-label="Bàn Cờ Tỷ Phú 3D" role="img" />;
}
