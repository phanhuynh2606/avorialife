// Cung Giải Trí trong nhà 40 × 30 m: mỗi trò một bàn thật (mặt bàn vẽ đúng kiểu bàn cờ/bài), biển tên treo trên bàn.
// Đứng gần bàn bấm E mở sảnh minigame chọn sẵn trò đó; gần quầy anh Phúc bấm E mở sảnh chung; ra cửa thì về phố.
import { useGLTF } from "@react-three/drei";
import { useFrame, type ThreeElements } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three/webgpu";
import { INTERIORS, MINIGAME_CONFIG, type GameHallDef, type GameTable } from "@avoria/game-config";
import type { TableSummary } from "@avoria/contracts";
import type { GameBridge } from "../bridge";
import { useDispose } from "../hooks/use-dispose";
import { RemotePlayers } from "../RemotePlayers";
import { KeyPrompt, RoomShell, Sofa, WALL_H, ZoneSign, useKeyE, useRoomDoor } from "./shell";

// đứng trong bán kính này quanh tâm bàn (tính từ mép ghế) thì bàn sáng gợi ý
const NEAR = { board: 2.6, round: 3, big: 4.4 } as const;
const TOP = { board: 1.3, round: 2.2, big: 4.2 } as const;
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
  const { scene } = useGLTF(url(name));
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

/** Bàn chơi: vuông gỗ 2 ghế, tròn nỉ 4 ghế (bài; Bầu Cua nỉ đỏ), bàn Tỷ Phú lớn 6 ghế; đèn thả trên bàn. */
interface TableStat {
  waiting: number;
  playing: number;
  people: number;
  stakes: number[];
}

/** Gộp bàn sảnh theo trò: số bàn chờ còn ghế, bàn đang chơi, số ghế có người, các mức cược Xu. */
function statsByGame(tables: TableSummary[]) {
  const m = new Map<string, TableStat>();
  for (const t of tables) {
    if (t.status === "ended") continue;
    const s = m.get(t.game) ?? { waiting: 0, playing: 0, people: 0, stakes: [] };
    if (t.status === "playing") s.playing++;
    else if (t.filled < t.seats) s.waiting++;
    s.people += t.filled;
    if (t.economy === "xu_wager") s.stakes.push(t.stake);
    m.set(t.game, s);
  }
  return m;
}

const statText = (s?: TableStat) => {
  if (!s || (!s.waiting && !s.playing)) return "Trống · bấm E mở bàn";
  const xu = s.stakes.length ? ` · 🪙${Math.min(...s.stakes)}${s.stakes.length > 1 && Math.max(...s.stakes) !== Math.min(...s.stakes) ? `–${Math.max(...s.stakes)}` : ""}` : "";
  return `${s.waiting ? `🟢 ${s.waiting} chờ · ` : ""}${s.playing ? `🔴 ${s.playing} chơi · ` : ""}👥 ${s.people}${xu}`;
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
  const live = stat?.waiting ? "#7dff9a" : stat?.playing ? "#ffd36a" : "#b9b4aa";
  const tex = useMemo(() => faceTexture(t), [t]);
  useDispose(tex, (x) => x?.dispose());
  const top = TOP[t.kind];
  const round = t.kind === "round";
  const seats = t.kind === "board" ? 2 : t.kind === "round" ? 4 : 6;
  const seatR = round ? top / 2 + 0.55 : top / 2 + 0.5;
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
      {Array.from({ length: seats }, (_, i) => (
        <Chair key={i} a={(i / seats) * Math.PI * 2 + (t.kind === "board" ? Math.PI / 2 : 0)} r={seatR} />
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
        intensity={near ? 26 : stat?.waiting || stat?.playing ? 20 : 9}
        distance={t.kind === "big" ? 9 : 6}
        color={stat?.waiting ? "#c8ffd2" : "#ffe6b8"}
      />
      <ZoneSign name={MINIGAME_CONFIG.games[t.game]?.name ?? t.game} x={0} y={0} h={4.05} size={t.kind === "big" ? 3.6 : 2.4} />
      <StatusSign text={statText(stat)} color={live} h={3.68} size={t.kind === "big" ? 3.6 : 2.6} />
      {near && <KeyPrompt y={2.1} text="Chơi" />}
    </group>
  );
}

/** `code`: mã phòng (kind game_hall) trong INTERIORS. */
export function GameHallRoom({ bridge, code }: { bridge: GameBridge; code: string }) {
  const def = INTERIORS[code] as GameHallDef;
  const { w, d, counter } = def;
  const playerPos = useRoomDoor(bridge, code);
  const [near, setNear] = useState<number | null>(null);
  const [stats, setStats] = useState(() => new Map<string, TableStat>());
  useEffect(() => bridge.onCommand((c) => { if (c.type === "hallTables") setStats(statsByGame(c.tables)); }), [bridge]);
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
    const t = nearRef.current !== null ? def.tables[nearRef.current] : undefined;
    if (t) bridge.emit({ type: "openCityPoi", code: def.poi, game: t.game });
    else if (Math.hypot(counter.x - playerPos.x, counter.y - playerPos.z) < 3) bridge.emit({ type: "openCityPoi", code: def.poi });
  });

  return (
    <group>
      <hemisphereLight args={["#fff3e0", "#8a6a4a", 1]} />
      {/* sàn gỗ ấm + thảm từng khu + lối thảm đỏ từ cửa vào Sảnh Tỷ Phú */}
      <mesh rotation-x={-Math.PI / 2} position={[w / 2, 0, d / 2]} receiveShadow>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial color="#b98a5a" roughness={0.35} />
      </mesh>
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
          <Table key={t.game} t={t} near={near === i} stat={stats.get(t.game)} />
        ))}
        {/* dây nhung chắn trước Sảnh Tỷ Phú, chừa lối thảm đỏ ở giữa */}
        {[14.6, 16.2, 22.2, 23.8].map((x) => (
          <Model key={x} name="velvet-rope" position={[x, 0, 10.6]} rotation-y={Math.PI / 2} />
        ))}
        {[
          [2, 28.5],
          [38, 28.5],
          [16, 28.5],
          [24, 28.5],
          [2, 10.5],
          [38, 10.5],
        ].map(([x, y]) => (
          <Model key={`${x}:${y}`} name="urn-palm" position={[x!, 0, y!]} />
        ))}
      </Suspense>
      {/* góc chờ cạnh cửa */}
      <Sofa x={31.8} y={27} />
      <Sofa x={36.3} y={27} />
      <RemotePlayers bridge={bridge} />
    </group>
  );
}
