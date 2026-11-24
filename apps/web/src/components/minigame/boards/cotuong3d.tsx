"use client";

// Bàn Cờ Tướng 3D procedural (0 file .glb), lazy-load từ cotuong.tsx.
// Render theo yêu cầu: chỉ chạy requestAnimationFrame khi quân đang bay hoặc đang xoay camera → chờ nước thì 0 khung hình.
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { holdPause3d } from "../../../lib/pause-3d";
import { ICON, PALETTE, hanFont, isRed, label, trackIds, type Board, type Face, type HanFont, type Theme } from "./cotuong-pieces";

interface Props {
  board: Board;
  last: { from: number; to: number } | null;
  sel: number | null;
  chk: number;
  hint: { from: number; to: number } | null;
  flip: boolean;
  face: Face;
  theme: Theme;
  font: HanFont;
  /** Ô đi được của quân đang chọn (chấm/vòng). */
  targets: Set<number> | null;
  onPick: (i: number) => void;
}

const BASE_Y = 0.16; // mặt bàn
const at = (i: number) => new THREE.Vector3((i % 9) - 4, BASE_Y, Math.floor(i / 9) - 4.5);

/** Vẽ mặt bàn 9×10 giao điểm lên canvas (cùng hình học với SVG bàn 2D). */
function drawBoard(han: boolean, theme: Theme) {
  const pal = PALETTE[theme];
  const S = 1.5;
  const c = document.createElement("canvas");
  c.width = 900 * S;
  c.height = 1000 * S;
  const g = c.getContext("2d")!;
  g.scale(S, S);
  const grad = g.createLinearGradient(0, 0, 900, 1000);
  grad.addColorStop(0, pal.b1);
  grad.addColorStop(1, pal.b2);
  g.fillStyle = grad;
  g.fillRect(0, 0, 900, 1000);
  g.strokeStyle = pal.line;
  g.lineCap = "round";
  const X = (n: number) => 50 + n * 100, Y = (n: number) => 50 + n * 100;
  const line = (x1: number, y1: number, x2: number, y2: number) => {
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  };
  g.lineWidth = 6;
  g.strokeRect(44, 44, 812, 912);
  g.lineWidth = 2.5;
  for (let r = 0; r < 10; r++) line(X(0), Y(r), X(8), Y(r));
  for (let k = 0; k < 9; k++) {
    if (k === 0 || k === 8) line(X(k), Y(0), X(k), Y(9));
    else {
      line(X(k), Y(0), X(k), Y(4));
      line(X(k), Y(5), X(k), Y(9));
    }
  }
  line(X(3), Y(0), X(5), Y(2));
  line(X(5), Y(0), X(3), Y(2));
  line(X(3), Y(7), X(5), Y(9));
  line(X(5), Y(7), X(3), Y(9));
  const marks = [[2, 1], [2, 7], [7, 1], [7, 7], ...[3, 6].flatMap((r) => [0, 2, 4, 6, 8].map((k) => [r, k]))];
  for (const [r, k] of marks) {
    for (const sx of [-1, 1]) {
      if (k! + sx < 0 || k! + sx > 8) continue;
      for (const sy of [-1, 1]) {
        const x = X(k!) + sx * 10, y = Y(r!) + sy * 10;
        g.beginPath();
        g.moveTo(x + sx * 22, y);
        g.lineTo(x, y);
        g.lineTo(x, y + sy * 22);
        g.stroke();
      }
    }
  }
  g.fillStyle = pal.line;
  g.font = `700 ${han ? 54 : 40}px ${han ? "serif" : "system-ui, sans-serif"}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(han ? "楚 河" : "SỞ HÀ", 225, 500);
  g.fillText(han ? "漢 界" : "HÁN GIỚI", 675, 500);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Mặt quân: nền theo chất liệu, 2 vòng viền, chữ Việt/Hán hoặc hình vẽ (Path2D từ cùng path SVG bản 2D). */
function faceTexture(p: string, face: Face, theme: Theme, font: HanFont) {
  const pal = PALETTE[theme];
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(100, 90, 10, 128, 128, 128);
  grad.addColorStop(0, pal.pcHi);
  grad.addColorStop(1, pal.pc);
  g.fillStyle = grad;
  g.beginPath();
  g.arc(128, 128, 128, 0, Math.PI * 2);
  g.fill();
  const ink = isRed(p) ? pal.red : pal.black;
  g.strokeStyle = ink;
  g.lineWidth = 8;
  g.beginPath();
  g.arc(128, 128, 104, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = ink;
  if (face === "icon") {
    // Khung icon 100×100 → giữa mặt quân, rộng ~150px
    g.translate(53, 53);
    g.scale(1.5, 1.5);
    g.fill(new Path2D(ICON[p.toUpperCase()]!), "evenodd");
  } else {
    const han = face === "han";
    const text = label(p, han);
    const hf = hanFont(font);
    g.font = han ? `${hf.weight} 130px ${hf.family}` : `900 ${text.length > 4 ? 58 : 70}px system-ui, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, 128, 136);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export default function CoTuong3D(props: Props) {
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
    scene.background = new THREE.Color("#3b2a1a");
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    const controls = new OrbitControls(camera, renderer.domElement);
    const viewDist = () => 19.5 / Math.min(1, camera.aspect * 1.05);
    controls.enablePan = false;
    controls.minPolarAngle = 0.15;
    controls.maxPolarAngle = 1.35;
    controls.minDistance = 9;
    controls.maxDistance = 30;

    scene.add(new THREE.HemisphereLight("#fff6e6", "#5a3a1a", 1.4));
    const sun = new THREE.DirectionalLight("#fff0d0", 2.4);
    sun.position.set(4, 12, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7 });
    scene.add(sun);

    const disposables: { dispose(): void }[] = [];
    const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);

    // Mặt bàn gỗ tròn ấm + bàn cờ (mặt trên là texture lưới; các mặt bên gỗ đậm)
    const tableMat = keep(new THREE.MeshStandardMaterial({ color: PALETTE[props.theme].table, roughness: 0.6 }));
    const table = new THREE.Mesh(keep(new THREE.CylinderGeometry(9, 9, 0.4, 64)), tableMat);
    table.position.y = -0.4;
    table.receiveShadow = true;
    let boardTex = drawBoard(props.face === "han", props.theme);
    const topMat = keep(new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.75 }));
    const sideMat = keep(new THREE.MeshStandardMaterial({ color: PALETTE[props.theme].edge, roughness: 0.7 }));
    const boardMesh = new THREE.Mesh(keep(new THREE.BoxGeometry(9.6, 0.36, 10.6)), [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]);
    boardMesh.position.y = BASE_Y - 0.18;
    boardMesh.receiveShadow = boardMesh.castShadow = true;
    scene.add(table, boardMesh);

    // Quân gỗ tiện tròn có vát (Lathe) + mặt chữ; texture mặt cache theo loại quân (tối đa 14)
    const pieceGeo = keep(new THREE.LatheGeometry([[0, 0], [0.4, 0], [0.43, 0.03], [0.43, 0.17], [0.4, 0.21], [0, 0.21]].map(([x, y]) => new THREE.Vector2(x, y)), 40));
    const faceGeo = keep(new THREE.CircleGeometry(0.37, 40));
    faceGeo.rotateX(-Math.PI / 2);
    const woodMat = keep(new THREE.MeshStandardMaterial({ color: PALETTE[props.theme].pc, roughness: 0.55 }));
    const faces = new Map<string, THREE.MeshStandardMaterial>();
    const faceMat = (p: string) => {
      const { face, theme, font } = live.current;
      const k = `${p}|${face}|${theme}|${font}`;
      let m = faces.get(k);
      if (!m) {
        m = new THREE.MeshStandardMaterial({ map: faceTexture(p, face, theme, font), roughness: 0.6 });
        faces.set(k, m);
      }
      return m;
    };
    const pieces = new Map<string, THREE.Group>();
    const makePiece = (p: string) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(pieceGeo, woodMat);
      const face = new THREE.Mesh(faceGeo, faceMat(p));
      face.position.y = 0.212;
      face.name = "face";
      body.castShadow = true;
      g.add(body, face);
      g.userData.p = p;
      scene.add(g);
      return g;
    };

    // Vòng phẳng trên mặt bàn: chọn (vàng), nước cuối (cam), chiếu (đỏ), gợi ý (xanh) — dựng sẵn, chỉ bật/tắt
    const ringGeo = keep(new THREE.RingGeometry(0.44, 0.52, 40));
    ringGeo.rotateX(-Math.PI / 2);
    const ring = (color: string) => {
      const m = new THREE.Mesh(ringGeo, keep(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 })));
      m.visible = false;
      scene.add(m);
      return m;
    };
    const selRing = ring("#ffd34d"), chkRing = ring("#ff3b30");
    const lastRings = [ring("#ff9f2e"), ring("#ff9f2e")], hintRings = [ring("#2fb4ff"), ring("#2fb4ff")];
    const putRing = (m: THREE.Mesh, i: number | null | undefined) => {
      m.visible = i !== null && i !== undefined && i >= 0;
      if (m.visible) m.position.copy(at(i!)).setY(BASE_Y + 0.005);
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
    // ── Render theo yêu cầu ──
    interface Tween { t0: number; dur: number; step: (k: number) => void }
    const tweens: Tween[] = [];
    let raf = 0;
    const frame = () => {
      raf = 0;
      const t = performance.now();
      for (let i = tweens.length - 1; i >= 0; i--) {
        const tw = tweens[i]!;
        const k = tw.dur ? Math.min(1, (t - tw.t0) / tw.dur) : 1;
        tw.step(k);
        if (k >= 1) tweens.splice(i, 1);
      }
      renderer.render(scene, camera);
      if (tweens.length) raf = requestAnimationFrame(frame);
    };
    const invalidate = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    controls.addEventListener("change", invalidate);

    let ids: Map<number, string> | null = null;
    let idBoard: Board | null = null;
    let flipped: boolean | null = null;
    let faceNow = props.face, themeNow = props.theme, fontNow = props.font;
    const sync = () => {
      const { board, last, sel, chk, hint, flip, face, theme, font, targets } = live.current;
      if (face !== faceNow || theme !== themeNow || font !== fontNow) {
        faceNow = face;
        themeNow = theme;
        fontNow = font;
        const pal = PALETTE[theme];
        tableMat.color.set(pal.table);
        sideMat.color.set(pal.edge);
        woodMat.color.set(pal.pc);
        boardTex.dispose();
        boardTex = drawBoard(face === "han", theme);
        topMat.map = boardTex;
        topMat.needsUpdate = true;
        pieces.forEach((g) => (((g.getObjectByName("face") as THREE.Mesh).material = faceMat(g.userData.p as string))));
      }
      if (flipped !== flip) {
        // Đặt camera phía người đang ngồi: Đỏ nhìn từ +z, Đen từ −z
        flipped = flip;
        camera.position.set(0, 12.5, flip ? -9 : 9).setLength(viewDist());
        controls.target.set(0, 0, 0);
        controls.update();
      }
      if (idBoard !== board) {
        const before = ids;
        ids = trackIds(ids, idBoard, board, last);
        idBoard = board;
        const alive = new Set(ids.values());
        // Quân bị ăn: gỡ khỏi cảnh
        for (const [id, g] of pieces) if (!alive.has(id)) {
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
          // Nước đi mới: nhấc lên bay vòng cung nhẹ sang giao điểm mới
          const from = g.position.clone(), piece = g;
          const moved = before && last && before.get(last.from) === id;
          tweens.push({
            t0: performance.now(), dur: reduce || !moved ? 0 : 260,
            step: (k) => {
              piece.position.lerpVectors(from, target, k);
              piece.position.y = BASE_Y + Math.sin(k * Math.PI) * 0.35;
            },
          });
        }
      }
      // Quân đang chọn nhấc nhẹ
      for (const [i, id] of ids!) {
        const g = pieces.get(id)!;
        const lift = i === sel ? 0.18 : 0;
        if (!tweens.length) g.position.y = BASE_Y + lift;
      }
      putRing(selRing, sel);
      putRing(chkRing, chk);
      putRing(lastRings[0]!, last?.from);
      putRing(lastRings[1]!, last?.to);
      putRing(hintRings[0]!, hint?.from);
      putRing(hintRings[1]!, hint?.to);
      const list = targets ? [...targets] : [];
      marks.forEach((m, k) => {
        const i = list[k];
        m.visible = i !== undefined;
        if (i === undefined) return;
        m.geometry = board[i] ? capGeo : dotGeo;
        m.position.copy(at(i)).setY(BASE_Y + 0.008);
      });
      invalidate();
    };
    api.current = { sync };

    // Chạm: kéo < 7px mới tính; chiếu tia xuống mặt bàn lấy giao điểm gần nhất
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
      const c = Math.round(hit.x + 4), row = Math.round(hit.z + 4.5);
      if (c < 0 || c > 8 || row < 0 || row > 9) return;
      if (Math.hypot(hit.x - (c - 4), hit.z - (row - 4.5)) > 0.55) return;
      live.current.onPick(row * 9 + c);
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
      // Khung hẹp thì lùi camera cho thấy trọn bàn 10 hàng
      camera.position.setLength(viewDist());
      controls.update();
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
      faces.forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
      boardTex.dispose();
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
  }, [props.board, props.last, props.sel, props.chk, props.hint, props.targets, props.flip, props.face, props.theme, props.font]);

  return <div ref={host} className="xq-3d" role="img" aria-label="Bàn Cờ Tướng 3D" />;
}
