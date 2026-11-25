// Cung Giải Trí trong nhà 40 × 30 m: mỗi trò một bàn thật (mặt bàn vẽ đúng kiểu bàn cờ/bài), biển tên treo trên bàn.
// Đứng gần bàn bấm E mở sảnh minigame chọn sẵn trò đó; gần quầy anh Phúc bấm E mở sảnh chung; ra cửa thì về phố.
import { useGLTF } from "@react-three/drei";
import { useFrame, type ThreeElements } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three/webgpu";
import { INTERIORS, MINIGAME_CONFIG, flightPoint, flightRect, floorFlights, hallFloorHeight, onFlight, type Flight, type GameHallDef, type GameTable } from "@avoria/game-config";
import type { TableSummary } from "@avoria/contracts";
import type { GameBridge } from "../bridge";
import { useDispose } from "../hooks/use-dispose";
import { RemotePlayers } from "../RemotePlayers";
import { KeyPrompt, RoomShell, Sofa, WALL_H, ZoneSign, useKeyE, useRoomDoor } from "./shell";
import { TABLE_SEATS, TOP, chairAt, setHallSeats } from "./hall-seats";

// đứng trong bán kính này quanh tâm bàn (tính từ mép ghế) thì bàn sáng gợi ý
const NEAR = { board: 2.6, round: 3, big: 4.4 } as const;
const TABLE_H = 0.78;

type Draw = (g: CanvasRenderingContext2D, n: number) => void;
const grid = (bg: string, line: string, cols: number, rows: number): Draw => (g, n) => {
  g.fillStyle = bg;
  g.fillRect(0, 0, n, n);
  g.strokeStyle = line;
  g.lineWidth = 3;
  const m = n * 0.08;
  for (let i = 0; i <= cols; i++) g.strokeRect(m + ((n - 2 * m) * i) / cols, m, 0, n - 2 * m);
  for (let j = 0; j <= rows; j++) g.strokeRect(m, m + ((n - 2 * m) * j) / rows, n - 2 * m, 0);
};
// mặt bàn từng trò: đủ nhận ra từ xa, không cần đúng thế cờ
const FACE: Record<string, Draw> = {
  cotuong: grid("#e8c88a", "#6b3a1a", 8, 9),
  caro: grid("#f4f1e6", "#7a8fa8", 12, 12),
  cothu: grid("#9fcf7a", "#2f6b3a", 7, 9),
  bantau: grid("#2d6fa8", "#cfe6ff", 10, 10),
  covua: (g, n) => {
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      g.fillStyle = (i + j) % 2 ? "#7a4e2d" : "#f0d9b5";
      g.fillRect((i * n) / 8, (j * n) / 8, n / 8, n / 8);
    }
  },
  cangua: (g, n) => {
    ["#d23a2e", "#2f7fd0", "#e8b92a", "#3a9a4a"].forEach((c, i) => {
      g.fillStyle = c;
      g.fillRect((i % 2) * (n / 2), Math.floor(i / 2) * (n / 2), n / 2, n / 2);
    });
    g.fillStyle = "#f6f1e4";
    g.fillRect(n * 0.4, 0, n * 0.2, n);
    g.fillRect(0, n * 0.4, n, n * 0.2);
  },
  oanquan: (g, n) => {
    g.fillStyle = "#c79a5c";
    g.fillRect(0, 0, n, n);
    g.fillStyle = "#7a5230";
    for (let i = 0; i < 5; i++) for (const y of [0.38, 0.62]) {
      g.beginPath();
      g.arc(n * (0.22 + i * 0.14), n * y, n * 0.055, 0, Math.PI * 2);
      g.fill();
    }
    for (const x of [0.08, 0.92]) {
      g.beginPath();
      g.ellipse(n * x, n * 0.5, n * 0.06, n * 0.14, 0, 0, Math.PI * 2);
      g.fill();
    }
  },
  typhu: (g, n) => {
    g.fillStyle = "#d8ecd0";
    g.fillRect(0, 0, n, n);
    const cols = ["#d23a2e", "#e8b92a", "#3a9a4a", "#2f7fd0", "#8a4fc0", "#e07a2a"];
    const s = n / 11;
    for (let i = 0; i < 40; i++) {
      const side = Math.floor(i / 10), k = i % 10;
      // 40 ô chạy quanh viền theo chiều kim đồng hồ
      const x = [k, 10, 10 - k, 0][side]!, y = [0, k, 10, 10 - k][side]!;
      g.fillStyle = "#fffaf0";
      g.fillRect(x * s + 2, y * s + 2, s - 4, s - 4);
      g.fillStyle = cols[i % 6]!;
      g.fillRect(x * s + 2, y * s + 2, s - 4, s * 0.25);
    }
    g.fillStyle = "#a3262a";
    g.font = `900 ${n * 0.09}px 'Be Vietnam Pro', sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("TỶ PHÚ", n / 2, n / 2);
  },
};

function faceTexture(t: GameTable) {
  const draw = FACE[t.game];
  if (!draw) return null;
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  draw(c.getContext("2d")!, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Đồ nội thất từ Hotel Casino kit của Polyfork (low-poly, màu theo đỉnh, kích thước mét thật): public/models/polyfork/casino-*.glb
type Prop = "chair" | "pendant-lamp" | "pit-sign" | "chandelier" | "urn-palm" | "velvet-rope";
const url = (n: Prop) => `/models/polyfork/casino-${n}.glb`;

function Model({ name, ...rest }: { name: Prop } & ThreeElements["group"]) {
  const { scene } = useGLTF(url(name), false, true);
  const obj = useMemo(() => scene.clone(), [scene]);
  return <primitive object={obj} {...rest} />;
}

/** Dây treo từ trần xuống móc của đèn (mẫu đèn dựng cho trần 4 m, phòng mình cao 7 m). */
const Cord = ({ from, x = 0 }: { from: number; x?: number }) => (
  <mesh position={[x, (from + WALL_H) / 2, 0]}>
    <cylinderGeometry args={[0.015, 0.015, WALL_H - from, 6]} />
    <meshStandardMaterial color="#2a1a12" />
  </mesh>
);

/** Ghế bàn chơi quay mặt vào tâm bàn (mẫu nhìn về +Z). */
const Chair = ({ a, r }: { a: number; r: number }) => <Model name="chair" position={[Math.sin(a) * r, 0, Math.cos(a) * r]} rotation-y={a + Math.PI} />;

/** Biển treo khu kiểu casino (nhãn trống), dán tên khu tiếng Việt lên cả hai mặt. */
function PitSign({ name, x, y, h }: { name: string; x: number; y: number; h: number }) {
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 160;
    const g = c.getContext("2d")!;
    g.fillStyle = "#f6d48a";
    g.font = "800 64px 'Be Vietnam Pro', serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(name.toUpperCase(), 256, 84, 480);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [name]);
  useDispose(tex, (t) => t.dispose());
  // mẫu biển: mặt biển quanh 2.95 m, hai thanh treo lên tới 4 m; dời cả khối để tâm biển ở độ cao h
  return (
    <group position={[x, h - 2.95, y]}>
      <Model name="pit-sign" />
      <Cord from={4} x={-0.9} />
      <Cord from={4} x={0.9} />
      {[0.1, -0.1].map((z) => (
        <mesh key={z} position={[0, 2.95, z]} rotation-y={z < 0 ? Math.PI : 0}>
          <planeGeometry args={[1.7, 0.53]} />
          <meshBasicMaterial map={tex} transparent toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

/** Bàn minigame thật đang gắn ở bàn 3D này (đã lọc theo phòng); undefined = trống. */
type TableStat = TableSummary;

const ECONOMY_LABEL: Record<TableSummary["economy"], string> = { free_chips: "Chơi vui", ticket: "Vé", xu_reward: "Thưởng Xu", xu_wager: "Cược" };
const statText = (s?: TableStat) => {
  if (!s) return "Trống · bấm E mở bàn";
  const eco = s.economy === "xu_wager" ? `Cược 🪙${s.stake}` : ECONOMY_LABEL[s.economy];
  return `${eco} · ${s.filled}/${s.seats} ghế · ${s.status === "playing" ? "Đang chơi" : "Đang chờ"}`;
};

/** Dòng trạng thái dưới tên bàn: nền tối, chữ màu theo tình trạng (xanh = có bàn chờ, vàng = đang chơi, xám = trống). */
function StatusSign({ text, color, h, size }: { text: string; color: string; h: number; size: number }) {
  const sprite = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 64;
    const g = c.getContext("2d")!;
    g.fillStyle = "rgba(20,20,26,0.85)";
    g.beginPath();
    g.roundRect(4, 4, 504, 56, 12);
    g.fill();
    g.fillStyle = color;
    g.font = "700 30px 'Be Vietnam Pro', sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, 256, 34, 490);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true }));
    sp.scale.set(size, size / 8, 1);
    return sp;
  }, [text, color, size]);
  useDispose(sprite, (sp) => {
    sp.material.map?.dispose();
    sp.material.dispose();
  });
  return <primitive object={sprite} position={[0, h, 0]} />;
}

function Table({ t, near, stat }: { t: GameTable; near: boolean; stat?: TableStat }) {
  const waiting = stat?.status === "waiting";
  const live = waiting ? "#7dff9a" : stat ? "#ffd36a" : "#b9b4aa";
  const tex = useMemo(() => faceTexture(t), [t]);
  useDispose(tex, (x) => x?.dispose());
  const top = TOP[t.kind];
  const round = t.kind === "round";
  const felt = t.game === "baucua" ? "#8a1f24" : "#1f6a43";
  return (
    <group position={[t.x, 0, t.y]}>
      {round ? (
        <mesh position-y={TABLE_H} castShadow receiveShadow>
          <cylinderGeometry args={[top / 2, top / 2, 0.08, 40]} />
          <meshStandardMaterial color={felt} roughness={0.95} />
        </mesh>
      ) : (
        <>
          <mesh position-y={TABLE_H - 0.03} castShadow receiveShadow>
            <boxGeometry args={[top + 0.16, 0.08, top + 0.16]} />
            <meshStandardMaterial color="#5b3a22" roughness={0.5} />
          </mesh>
          <mesh position-y={TABLE_H + 0.03} rotation-x={-Math.PI / 2}>
            <planeGeometry args={[top, top]} />
            <meshStandardMaterial map={tex} roughness={0.6} />
          </mesh>
        </>
      )}
      {round && (
        <mesh position-y={TABLE_H + 0.04} rotation-x={Math.PI / 2}>
          <torusGeometry args={[top / 2, 0.06, 8, 40]} />
          <meshStandardMaterial color="#5b3a22" roughness={0.5} />
        </mesh>
      )}
      {/* bài úp giữa bàn / 3 xúc xắc Bầu Cua */}
      {round &&
        [0, 1, 2].map((i) => (
          <mesh key={i} position={[(i - 1) * 0.35, TABLE_H + 0.06 + (t.game === "baucua" ? 0.1 : 0), 0]} rotation-y={i * 0.4}>
            <boxGeometry args={t.game === "baucua" ? [0.22, 0.22, 0.22] : [0.18, 0.02, 0.26]} />
            <meshStandardMaterial color={t.game === "baucua" ? "#f6f1e4" : "#c8342b"} />
          </mesh>
        ))}
      <mesh position-y={TABLE_H / 2}>
        <cylinderGeometry args={[0.1, round ? 0.4 : 0.3, TABLE_H, 12]} />
        <meshStandardMaterial color="#3b2a1e" roughness={0.6} />
      </mesh>
      {Array.from({ length: TABLE_SEATS[t.kind] }, (_, i) => (
        <Chair key={i} {...chairAt(t, i)} />
      ))}
      {/* đèn: bàn Tỷ Phú treo đèn chùm pha lê (đung đưa nhẹ), bàn khác đèn thả bàn chơi; bàn được nhắm/có người sáng hơn */}
      {t.kind === "big" ? (
        <group position-y={2.3}>
          <Model name="chandelier" />
          <Cord from={6.3} />
        </group>
      ) : (
        <group position-y={-0.6} rotation-y={t.kind === "board" ? Math.PI / 2 : 0}>
          <Model name="pendant-lamp" />
          <Cord from={3.4} x={-0.72} />
          <Cord from={3.4} x={0.72} />
        </group>
      )}
      {/* bàn có người chờ sáng xanh mời vào, đang chơi sáng vàng, trống thì mờ */}
      <pointLight
        position={[0, 2.9, 0]}
        intensity={near ? 26 : stat ? 20 : 9}
        distance={t.kind === "big" ? 9 : 6}
        color={waiting ? "#c8ffd2" : "#ffe6b8"}
      />
      <ZoneSign name={MINIGAME_CONFIG.games[t.game]?.name ?? t.game} x={0} y={0} h={4.05} size={t.kind === "big" ? 3.6 : 2.4} />
      <StatusSign text={statText(stat)} color={live} h={3.68} size={t.kind === "big" ? 3.6 : 2.6} />
      {near && <KeyPrompt y={2.1} text="Chơi" />}
    </group>
  );
}

/** Toạ độ 3D [x, y, z] từ (dọc thang, cao, ngang thang). */
const at3 = (f: Flight, a: number, h: number, c: number): [number, number, number] => (f.axis === "x" ? [a, h, c] : [c, h, a]);
/** Kích thước hộp [x, y, z] từ (dọc, cao, ngang). */
const size3 = (f: Flight, a: number, h: number, c: number): [number, number, number] => (f.axis === "x" ? [a, h, c] : [c, h, a]);

const GOLD = "#c9a45a";
const BALUSTER = 0.3; // khoảng cách con tiện lan can
const RAIL_H = 0.95;

/** Lan can: tay vịn + thanh dưới + con tiện dày, chạy từ a0 tới a1 dọc mép `c`; h(a) = cao chân lan can ở chỗ a. */
function Balustrade({ f, a0, a1, c, h }: { f: Flight; a0: number; a1: number; c: number; h: (a: number) => number }) {
  const n = Math.max(2, Math.round(Math.abs(a1 - a0) / BALUSTER));
  const len = Math.abs(a1 - a0);
  const dh = h(a1) - h(a0);
  const s = Math.sign(a1 - a0);
  const tilt = Math.atan2(dh, len);
  const rot: [number, number, number] = f.axis === "x" ? [0, 0, tilt * s] : [-tilt * s, 0, 0];
  const am = (a0 + a1) / 2;
  const hm = (h(a0) + h(a1)) / 2;
  const bar = (y: number, t: number) => (
    <mesh position={at3(f, am, hm + y, c)} rotation={rot}>
      <boxGeometry args={size3(f, Math.hypot(len, dh), t, t)} />
      <meshStandardMaterial color={GOLD} roughness={0.35} metalness={0.4} />
    </mesh>
  );
  return (
    <group>
      {bar(RAIL_H, 0.08)}
      {bar(0.12, 0.05)}
      {Array.from({ length: n + 1 }, (_, k) => {
        const a = a0 + ((a1 - a0) * k) / n;
        return (
          <mesh key={k} position={at3(f, a, h(a) + RAIL_H / 2, c)}>
            <boxGeometry args={[k === 0 || k === n ? 0.12 : 0.045, RAIL_H, k === 0 || k === n ? 0.12 : 0.045]} />
            <meshStandardMaterial color={GOLD} roughness={0.35} metalness={0.4} />
          </mesh>
        );
      })}
    </group>
  );
}

/**
 * Một đoạn thang sát tường. `up`: bậc nổi từ sàn lên tới trần tầng (đầu thang chui vào khối tường cao tới trần);
 * còn lại là lỗ thang xuống nhìn từ tầng trên: giếng thang bao quanh, bậc chìm dần từ đầu (0) tới chân (-rise).
 */
function FlightMesh({ f, up }: { f: Flight; up: boolean }) {
  const len = Math.abs(f.to - f.from);
  const n = Math.round(len / 0.35);
  const step = (f.to - f.from) / n;
  const s = Math.sign(f.to - f.from);
  const w = f.c1 - f.c0;
  const cm = (f.c0 + f.c1) / 2;
  const railC = f.rail + (f.rail === f.c0 ? -0.1 : 0.1);
  // độ cao mặt bậc ở chỗ a so với sàn tầng đang đứng
  const at = (a: number) => {
    const t = Math.min(1, Math.max(0, (a - f.from) / (f.to - f.from)));
    return up ? t * f.rise : -(1 - t) * f.rise;
  };
  return (
    <group>
      {Array.from({ length: n }, (_, i) => {
        const top = at(f.from + (i + 1) * step);
        // thang lên kéo khối từ sàn; thang xuống kéo khối từ đáy giếng để không hở gầm
        const base = up ? 0 : -f.rise - 0.2;
        return (
          <mesh key={i} position={at3(f, f.from + (i + 0.5) * step, (top + base) / 2, cm)} castShadow receiveShadow>
            <boxGeometry args={size3(f, Math.abs(step), Math.max(0.05, top - base), w)} />
            <meshStandardMaterial color={i % 2 ? "#7a4b2a" : "#8a5a34"} roughness={0.6} />
          </mesh>
        );
      })}
      {up ? (
        <>
          {/* lan can dốc theo thang, chừa chân thang để bước vào */}
          <Balustrade f={f} a0={f.from + s * 0.4} a1={f.to} c={railC} h={at} />
          {/* đầu thang chui vào khối tường cao tới trần (là sàn tầng trên) */}
          <mesh position={at3(f, f.to + s * 0.7, WALL_H / 2, cm - 0.1)}>
            <boxGeometry args={size3(f, 1.4, WALL_H, w + 0.2)} />
            <meshStandardMaterial color="#5a1a20" roughness={0.9} />
          </mesh>
        </>
      ) : (
        <>
          {/* giếng thang: tường + đáy (mặt trong) bao quanh lỗ, không lộ khoảng trống dưới sàn */}
          <mesh position={at3(f, (f.from + f.to) / 2, -f.rise / 2 - 0.2, cm)}>
            <boxGeometry args={size3(f, len, f.rise + 0.4, w)} />
            <meshStandardMaterial color="#5a1a20" roughness={0.9} side={THREE.BackSide} />
          </mesh>
          {/* lan can ngang dọc miệng lỗ; đầu thang (ngang sàn) bước xuống từ chiếu nghỉ */}
          <Balustrade f={f} a0={f.from} a1={f.to} c={railC} h={() => 0} />
          <Balustrade f={{ ...f, axis: f.axis === "x" ? "y" : "x" }} a0={f.c0 - 0.1} a1={f.c1} c={f.from - s * 0.05} h={() => 0} />
        </>
      )}
    </group>
  );
}

/** Sàn gỗ cả phòng, khoét lỗ thang xuống (tầng 2 trở lên) từ mép thang tới tường. */
function HallFloor({ w, d, hole }: { w: number; d: number; hole?: Flight }) {
  const geo = useMemo(() => {
    const s = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(w, 0), new THREE.Vector2(w, -d), new THREE.Vector2(0, -d)]);
    if (hole) {
      const r = flightRect(hole, hole.from, hole.to, hole.c0, hole.c1);
      // shape nằm trên mặt xy với y âm = vào trong phòng
      s.holes.push(new THREE.Path([new THREE.Vector2(r.x, -r.y), new THREE.Vector2(r.x, -(r.y + r.h)), new THREE.Vector2(r.x + r.w, -(r.y + r.h)), new THREE.Vector2(r.x + r.w, -r.y)]));
    }
    return new THREE.ShapeGeometry(s);
  }, [w, d, hole]);
  useDispose(geo, (g) => g.dispose());
  return (
    <mesh geometry={geo} rotation-x={-Math.PI / 2} receiveShadow>
      <meshStandardMaterial color="#b98a5a" roughness={0.35} />
    </mesh>
  );
}

/** Dải thảm mũi tên từ cửa chạy tới chân thang lên (canvas lặp chevron vàng trên nền đỏ). */
function StairsGuide({ from, to }: { from: { x: number; y: number }; to: { x: number; y: number } }) {
  const len = Math.hypot(to.x - from.x, to.y - from.y);
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = "#7a1f24";
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = "#f3c75a";
    // chevron chỉ về +x của texture
    g.beginPath();
    g.moveTo(30, 18);
    g.lineTo(90, 64);
    g.lineTo(30, 110);
    g.lineTo(52, 110);
    g.lineTo(112, 64);
    g.lineTo(52, 18);
    g.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.set(Math.round(len / 1.2), 1);
    return t;
  }, [len]);
  useDispose(tex, (t) => t.dispose());
  return (
    <mesh
      position={[(from.x + to.x) / 2, 0.008, (from.y + to.y) / 2]}
      rotation={[-Math.PI / 2, 0, -Math.atan2(to.y - from.y, to.x - from.x)]}
      receiveShadow
    >
      <planeGeometry args={[len, 1]} />
      <meshStandardMaterial map={tex} roughness={0.9} />
    </mesh>
  );
}

/** `code`: mã phòng (kind game_hall) trong INTERIORS. */
export function GameHallRoom({ bridge, code, room = 1 }: { bridge: GameBridge; code: string; room?: number }) {
  const def = INTERIORS[code] as GameHallDef;
  const { w, d, counter } = def;
  const floor = useMemo(() => (x: number, y: number) => hallFloorHeight(def, room, { x, y }), [def, room]);
  const playerPos = useRoomDoor(bridge, code, floor);
  // đi tới đầu kia của thang thì đổi tầng (một lần mỗi lần đi tới, quay lại sàn mới bắn lại được)
  const atEnd = useRef(false);
  const { up, down } = floorFlights(def, room);
  // biển treo phía trên lan can, lùi vào trong phòng để không lấp vào tường (biển luôn quay về camera)
  const wallSign = (f: Flight) => {
    const a = (f.from + f.to) / 2, c = f.rail === f.c0 ? f.rail - 1.2 : f.rail + 1.2;
    return f.axis === "x" ? { x: a, y: c } : { x: c, y: a };
  };
  useFrame(() => {
    const p = { x: playerPos.x, y: playerPos.z };
    const tu = up ? onFlight(up, p) : null;
    const td = down ? onFlight(down, p) : null;
    // lên gần đầu thang thì lên tầng; xuống gần chân lỗ thang thì xuống tầng
    const end = (tu ?? 0) > 0.92 ? 1 : td !== null && td < 0.08 ? -1 : 0;
    if (end && !atEnd.current) bridge.emit({ type: "changeFloor", dir: end });
    atEnd.current = !!end;
  });
  const [near, setNear] = useState<number | null>(null);
  // slot → bàn chưa kết thúc ở bàn 3D đó
  const [stats, setStats] = useState(() => new Map<number, TableStat>());
  useEffect(
    () =>
      bridge.onCommand((c) => {
        if (c.type !== "hallTables") return;
        setHallSeats(def.tables, c.tables);
        setStats(new Map(c.tables.flatMap((t) => (t.spot && t.status !== "ended" ? [[t.spot.slot, t] as const] : []))));
      }),
    [bridge, def.tables],
  );
  // ra khỏi phòng thì không ai còn ngồi
  useEffect(() => () => setHallSeats([], []), []);
  const nearRef = useRef<number | null>(null);
  useFrame(() => {
    let best: number | null = null;
    let bestD = Infinity;
    def.tables.forEach((t, i) => {
      const dist = Math.hypot(t.x - playerPos.x, t.y - playerPos.z);
      if (dist < NEAR[t.kind] && dist < bestD) [best, bestD] = [i, dist];
    });
    if (best !== nearRef.current) setNear((nearRef.current = best));
  });
  useKeyE(() => {
    const slot = nearRef.current;
    const t = slot !== null ? def.tables[slot] : undefined;
    if (t) bridge.emit({ type: "openCityPoi", code: def.poi, game: t.game, slot: slot! });
    else if (Math.hypot(counter.x - playerPos.x, counter.y - playerPos.z) < 3) bridge.emit({ type: "openCityPoi", code: def.poi });
  });

  return (
    <group>
      <hemisphereLight args={["#fff3e0", "#8a6a4a", 1]} />
      {/* sàn gỗ ấm + thảm từng khu + lối thảm đỏ từ cửa vào Sảnh Tỷ Phú */}
      <HallFloor w={w} d={d} hole={down} />
      <mesh rotation-x={-Math.PI / 2} position={[w / 2, 0.006, (10.5 + d) / 2]}>
        <planeGeometry args={[3.6, d - 10.5]} />
        <meshStandardMaterial color="#8a1f24" roughness={0.9} />
      </mesh>
      {def.zones.map((z) => (
        <group key={z.name}>
          <mesh rotation-x={-Math.PI / 2} position={[z.x + z.w / 2, 0.004, z.y + z.d / 2]} receiveShadow>
            <planeGeometry args={[z.w, z.d]} />
            <meshStandardMaterial color={z.color} roughness={0.85} />
          </mesh>
          <Suspense fallback={null}>
            <PitSign name={z.name} x={z.x + z.w / 2} y={z.y + 0.4} h={z.name === "Sảnh Tỷ Phú" ? 5.6 : 5.2} />
          </Suspense>
        </group>
      ))}
      {/* màn LED bảng xếp hạng sau bàn Tỷ Phú */}
      <mesh position={[w / 2, 3.4, 0.15]}>
        <planeGeometry args={[11, 3.2]} />
        <meshBasicMaterial color="#1a1030" toneMapped={false} />
      </mesh>
      <RoomShell code={code} npc="npc_anh_phuc" counterLabel="Quầy · Anh Phúc" backWall="#5a1a20" sideWall="#f3e6c8" />
      <Suspense fallback={null}>
        {def.tables.map((t, i) => (
          <Table key={i} t={t} near={near === i} stat={stats.get(i)} />
        ))}
        {/* dây nhung chắn trước Sảnh Tỷ Phú, chừa lối thảm đỏ ở giữa */}
        {[14.6, 16.2, 22.2, 23.8].map((x) => (
          <Model key={x} name="velvet-rope" position={[x, 0, 10.6]} rotation-y={Math.PI / 2} />
        ))}
        {[
          [2, 28.5],
          [16, 28.5],
          [2, 10.5],
          [38, 10.5],
        ].map(([x, y]) => (
          <Model key={`${x}:${y}`} name="urn-palm" position={[x!, 0, y!]} />
        ))}
      </Suspense>
      {up && <FlightMesh f={up} up />}
      {down && <FlightMesh f={down} up={false} />}
      {/* biển to treo cao trên tường ngay trên thang */}
      {up && <ZoneSign name={`Lên Tầng ${room + 1}`} {...wallSign(up)} h={5.8} size={4.2} />}
      {down && <ZoneSign name={`Xuống Tầng ${room - 1}`} {...wallSign(down)} h={up ? 3 : 4} size={4.2} />}
      {/* tầng trệt: thảm mũi tên từ cửa tới chân thang lên */}
      {up && room === 1 && <StairsGuide from={{ x: def.door.x + 1.8, y: flightPoint(up, 0).y + 0.9 }} to={{ x: up.c0 - 0.3, y: flightPoint(up, 0).y + 0.9 }} />}
      {/* góc chờ cạnh cửa */}
      <Sofa x={27.3} y={27} />
      <Sofa x={31.8} y={27} />
      <RemotePlayers bridge={bridge} />
    </group>
  );
}
