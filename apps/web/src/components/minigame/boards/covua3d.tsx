"use client";

// Bàn Cờ Vua 3D procedural (0 file .glb), lazy-load từ covua.tsx.
// Render theo yêu cầu: chỉ chạy requestAnimationFrame khi quân đang bay hoặc đang xoay camera → chờ nước thì 0 khung hình.
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { holdPause3d } from "../../../lib/pause-3d";
import { trackIds, type Board } from "./cotuong-pieces";

interface Props {
  board: Board;
  last: { from: number; to: number } | null;
  sel: number | null;
  chk: number;
  hint: { from: number; to: number } | null;
  flip: boolean;
  /** Ô đi được của quân đang chọn (chấm/vòng). */
  targets: Set<number> | null;
  onPick: (i: number) => void;
}

const BASE_Y = 0.12;
const at = (i: number) => new THREE.Vector3((i % 8) - 3.5, BASE_Y, Math.floor(i / 8) - 3.5);

// Mặt cắt tiện của từng loại quân (bán kính, độ cao), đế chung; Mã đùn riêng
const FOOT: [number, number][] = [[0, 0], [0.34, 0], [0.35, 0.03], [0.34, 0.07], [0.3, 0.1], [0.26, 0.13]];
const PROFILE: Record<string, [number, number][]> = {
  p: [[0.14, 0.36], [0.2, 0.4], [0.12, 0.44], [0.16, 0.52], [0.14, 0.6], [0.08, 0.65], [0, 0.66]],
  r: [[0.19, 0.3], [0.18, 0.5], [0.24, 0.55], [0.25, 0.6], [0.25, 0.74], [0.23, 0.76], [0.18, 0.76], [0.17, 0.66], [0, 0.65]],
  b: [[0.13, 0.5], [0.2, 0.55], [0.12, 0.6], [0.18, 0.74], [0.14, 0.84], [0.06, 0.92], [0.07, 0.95], [0, 0.98]],
  q: [[0.13, 0.6], [0.22, 0.66], [0.14, 0.7], [0.25, 0.94], [0.17, 0.96], [0.1, 1.0], [0, 1.04]],
  k: [[0.14, 0.66], [0.23, 0.71], [0.15, 0.75], [0.22, 0.98], [0, 1.0]],
  n: [[0.2, 0.3], [0, 0.3]],
};

/** Nối điểm biên dạng bằng đường cong Catmull-Rom (giữ điểm trục x=0 ở hai đầu) để thân quân tròn mịn, không gãy góc. */
function smooth(pts: [number, number][]) {
  const v = pts.map(([x, y]) => new THREE.Vector3(x, y, 0));
  const curve = new THREE.CatmullRomCurve3(v, false, "centripetal", 0.5);
  const out = curve.getPoints(pts.length * 6).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
  out[0]!.set(0, pts[0]![1]);
  out[out.length - 1]!.set(0, pts[pts.length - 1]![1]);
  return out;
}

function knightHead() {
  const s = new THREE.Shape();
  const pts: [number, number][] = [[-0.18, 0], [0.18, 0], [0.16, 0.18], [0.1, 0.28], [0.22, 0.4], [0.3, 0.48], [0.28, 0.58], [0.14, 0.62], [0.05, 0.74], [-0.02, 0.68], [-0.1, 0.74], [-0.14, 0.6], [-0.2, 0.44], [-0.2, 0.2]];
  s.moveTo(...pts[0]!);
  pts.slice(1).forEach((p) => s.lineTo(...p));
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.18, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2 });
  g.translate(0, 0.28, -0.09);
  return g;
}

/** Mặt bàn 8×8 vẽ canvas kèm toạ độ a–h / 1–8 theo phía người ngồi. */
function drawBoard(flip: boolean) {
  const N = 1024, s = N / 8;
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const g = c.getContext("2d")!;
  for (let r = 0; r < 8; r++)
    for (let f = 0; f < 8; f++) {
      g.fillStyle = (r + f) % 2 ? "#8f5f3a" : "#e6d2ad";
      g.fillRect(f * s, r * s, s, s);
    }
  g.font = "700 22px system-ui, sans-serif";
  for (let k = 0; k < 8; k++) {
    // Toạ độ in ở mép phía người chơi: chữ ở hàng sát mình, số ở cột trái của mình
    const fileSq = flip ? 7 - k : k;
    const row = flip ? 0 : 7;
    g.fillStyle = (row + fileSq) % 2 ? "#f0d9b5" : "#b58863";
    g.textAlign = "right";
    g.fillText("abcdefgh"[fileSq]!, fileSq * s + s - 6, row * s + s - 8);
    const rankRow = flip ? 7 - k : k;
    const col = flip ? 7 : 0;
    g.fillStyle = (rankRow + col) % 2 ? "#f0d9b5" : "#b58863";
    g.textAlign = "left";
    g.fillText(String(8 - rankRow), col * s + 6, rankRow * s + 24);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export default function CoVua3D(props: Props) {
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
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Tone mapping + ánh sáng môi trường dựng sẵn (RoomEnvironment) cho quân bóng có phản chiếu như bàn mẫu
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.8;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#2e2a26");
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    scene.environment = envTex;
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.minPolarAngle = 0.15;
    controls.maxPolarAngle = 1.35;
    controls.minDistance = 7;
    controls.maxDistance = 24;
    const viewDist = () => 15 / Math.min(1, camera.aspect * 1.05);

    scene.add(new THREE.HemisphereLight("#fff6e6", "#4a3a2a", 0.5));
    const sun = new THREE.DirectionalLight("#fff0d8", 1.5);
    sun.position.set(4, 10, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 4;
    sun.shadow.bias = -0.0005;
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
    scene.add(sun);

    const disposables: { dispose(): void }[] = [];
    const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);

    const table = new THREE.Mesh(keep(new THREE.CylinderGeometry(8, 8, 0.4, 64)), keep(new THREE.MeshStandardMaterial({ color: "#5a3a22", roughness: 0.6 })));
    table.position.y = -0.4;
    table.receiveShadow = true;
    let boardTex = drawBoard(props.flip);
    const topMat = keep(new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.45, envMapIntensity: 0.35 }));
    const frameMat = keep(new THREE.MeshStandardMaterial({ color: "#6a3e1e", roughness: 0.4, envMapIntensity: 0.5 }));
    const frame = new THREE.Mesh(keep(new THREE.BoxGeometry(8.8, 0.3, 8.8)), frameMat);
    frame.position.y = BASE_Y - 0.17;
    const top = new THREE.Mesh(keep(new THREE.PlaneGeometry(8, 8)), topMat);
    top.rotation.x = -Math.PI / 2;
    top.position.y = BASE_Y - 0.015;
    frame.receiveShadow = top.receiveShadow = true;
    scene.add(table, frame, top);

    // Hình quân: Lathe cho 5 loại, Mã = đế Lathe + đầu đùn; vương miện Vua thêm chữ thập
    const geo: Record<string, THREE.BufferGeometry[]> = {};
    for (const k of Object.keys(PROFILE)) {
      geo[k] = [keep(new THREE.LatheGeometry(smooth([...FOOT, ...PROFILE[k]!]), 64))];
    }
    geo.n!.push(keep(knightHead()));
    geo.k!.push(keep(new THREE.BoxGeometry(0.05, 0.2, 0.05).translate(0, 1.08, 0)), keep(new THREE.BoxGeometry(0.15, 0.05, 0.05).translate(0, 1.1, 0)));
    const mats = {
      w: keep(new THREE.MeshPhysicalMaterial({ color: "#d8cdb8", roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 0.6 })),
      b: keep(new THREE.MeshPhysicalMaterial({ color: "#1c1a19", roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.15, envMapIntensity: 1.1 })),
    };
    const pieces = new Map<string, THREE.Group>();
    const makePiece = (p: string) => {
      const g = new THREE.Group();
      const white = p === p.toUpperCase();
      for (const gm of geo[p.toLowerCase()]!) {
        const m = new THREE.Mesh(gm, white ? mats.w : mats.b);
        m.castShadow = true;
        g.add(m);
      }
      // Mã nhìn chéo 45° về phía đối phương để người chơi thấy rõ hình đầu ngựa (nhìn thẳng chỉ thấy cạnh mỏng)
      if (p.toLowerCase() === "n") g.rotation.y = white ? Math.PI / 4 : (-3 * Math.PI) / 4;
      scene.add(g);
      return g;
    };

    // Ô tô màu nằm trên mặt bàn: nước cuối (vàng), chọn (xanh lá), chiếu (đỏ), gợi ý (xanh dương)
    const sqGeo = keep(new THREE.PlaneGeometry(0.98, 0.98));
    sqGeo.rotateX(-Math.PI / 2);
    const tile = (color: string, opacity: number) => {
      const m = new THREE.Mesh(sqGeo, keep(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })));
      m.visible = false;
      scene.add(m);
      return m;
    };
    const lastT = [tile("#f6d743", 0.55), tile("#f6d743", 0.55)];
    const selT = tile("#5fbf3a", 0.6), chkT = tile("#ff2a20", 0.7);
    const hintT = [tile("#2fb4ff", 0.6), tile("#2fb4ff", 0.6)];
    const put = (m: THREE.Mesh, i: number | null | undefined) => {
      m.visible = i !== null && i !== undefined && i >= 0;
      if (m.visible) m.position.copy(at(i!)).setY(BASE_Y - 0.01);
    };

    // Chấm ô đi được (ô trống) / vòng ăn (có quân): dựng sẵn 40 cái, chỉ bật tắt và đặt chỗ
    const dotGeo = keep(new THREE.CircleGeometry(0.15, 24));
    dotGeo.rotateX(-Math.PI / 2);
    const capGeo = keep(new THREE.RingGeometry(0.38, 0.47, 40));
    capGeo.rotateX(-Math.PI / 2);
    const markMat = keep(new THREE.MeshBasicMaterial({ color: "#2a1e12", transparent: true, opacity: 0.45, depthWrite: false }));
    const marks = Array.from({ length: 40 }, () => {
      const m = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(dotGeo, markMat);
      m.visible = false;
      scene.add(m);
      return m;
    });
    interface Tween { t0: number; dur: number; step: (k: number) => void }
    const tweens: Tween[] = [];
    let raf = 0;
    const loop = () => {
      raf = 0;
      const t = performance.now();
      for (let i = tweens.length - 1; i >= 0; i--) {
        const tw = tweens[i]!;
        const k = tw.dur ? Math.min(1, (t - tw.t0) / tw.dur) : 1;
        tw.step(k);
        if (k >= 1) tweens.splice(i, 1);
      }
      renderer.render(scene, camera);
      if (tweens.length) raf = requestAnimationFrame(loop);
    };
    const invalidate = () => {
      if (!raf) raf = requestAnimationFrame(loop);
    };
    controls.addEventListener("change", invalidate);

    let ids: Map<number, string> | null = null;
    let idBoard: Board | null = null;
    let flipped: boolean | null = null;
    const sync = () => {
      const { board, last, sel, chk, hint, flip, targets } = live.current;
      if (flipped !== flip) {
        flipped = flip;
        boardTex.dispose();
        boardTex = drawBoard(flip);
        topMat.map = boardTex;
        topMat.needsUpdate = true;
        // Camera phía người đang ngồi: Trắng nhìn từ +z, Đen từ −z
        camera.position.set(0, 8, flip ? -9 : 9).setLength(viewDist());
        controls.update();
      }
      if (idBoard !== board) {
        const before = ids;
        ids = trackIds(ids, idBoard, board, last);
        idBoard = board;
        const alive = new Set(ids.values());
        for (const [id, g] of pieces)
          if (!alive.has(id)) {
            scene.remove(g);
            pieces.delete(id);
          }
        for (const [i, id] of ids) {
          let g = pieces.get(id);
          const target = at(i);
          if (!g) {
            g = makePiece(board[i]!);
            pieces.set(id, g);
            g.position.copy(target);
            continue;
          }
          if (g.position.distanceTo(target) < 0.01) continue;
          // Nước đi mới: nhấc lên bay vòng cung; Mã nhảy cao hơn
          const from = g.position.clone(), piece = g;
          const moved = before && last && before.get(last.from) === id;
          const h = board[i]!.toLowerCase() === "n" ? 0.7 : 0.35;
          tweens.push({
            t0: performance.now(), dur: reduce || !moved ? 0 : 280,
            step: (k) => {
              piece.position.lerpVectors(from, target, k);
              piece.position.y = BASE_Y + Math.sin(k * Math.PI) * h;
            },
          });
        }
      }
      for (const [i, id] of ids!) {
        const g = pieces.get(id)!;
        if (!tweens.length) g.position.y = BASE_Y + (i === sel ? 0.2 : 0);
      }
      put(lastT[0]!, last?.from);
      put(lastT[1]!, last?.to);
      put(selT, sel);
      put(chkT, chk);
      put(hintT[0]!, hint?.from);
      put(hintT[1]!, hint?.to);
      const list = targets ? [...targets] : [];
      marks.forEach((m, k) => {
        const i = list[k];
        m.visible = i !== undefined;
        if (i === undefined) return;
        m.geometry = board[i] ? capGeo : dotGeo;
        m.position.copy(at(i)).setY(BASE_Y - 0.005);
      });
      invalidate();
    };
    api.current = { sync };

    // Chạm: kéo < 7px mới tính; chiếu tia xuống mặt bàn lấy ô
    const ray = new THREE.Raycaster();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BASE_Y);
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 7) return;
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const hit = ray.ray.intersectPlane(plane, new THREE.Vector3());
      if (!hit) return;
      const f = Math.floor(hit.x + 4), row = Math.floor(hit.z + 4);
      if (f < 0 || f > 7 || row < 0 || row > 7) return;
      live.current.onPick(row * 8 + f);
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
      if (flipped !== null) {
        camera.position.setLength(viewDist());
        controls.update();
      }
      invalidate();
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    fit();
    sync();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      controls.dispose();
      boardTex.dispose();
      envTex.dispose();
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
  }, [props.board, props.last, props.sel, props.chk, props.hint, props.targets, props.flip]);

  return <div ref={host} className="xq-3d cv-3d" role="img" aria-label="Bàn Cờ Vua 3D" />;
}
