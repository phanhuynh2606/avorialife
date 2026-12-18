// Biển tên phố kiểu Hà Nội (xanh, chữ trắng) ở góc giao lộ + bia tên công trình biểu tượng.
// Toàn bộ chữ vẽ vào 1 atlas canvas, mọi biển gộp 1 geometry → 1 draw call cho chữ, 1 cho cột/khung.
import { useDispose } from "../hooks/use-dispose";
import { memo, useContext, useEffect, useMemo, useRef, useState } from "react";
import { schedulePreparation } from "../preparation-frame";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  FUEL_STATIONS,
  HANOI_MAP,
  HANOI_SERVICES,
  HANOI_SURFACE,
  LAKE_BOARDWALK_APPROACH,
  SERVICE_BUILDINGS,
  SIDEWALK_WIDTH,
  THAP_BUT,
  THE_HUC,
  hanoiFootHeight,
  hanoiSurfaceAt,
  indexHanoiStreets,
  isPedestrianPath,
  roadWidth,
  type HanoiMap,
  type HanoiPoint as Point,
} from "@avoria/game-config";
import { isNhaOngLot } from "./hanoi-houses";
import { hanoiKitLots, KIT_SIGNS } from "./HanoiPropsLayer";
import { planDistrictSigns, type DistrictSign } from "./district-signs";
import { TRANG_TIEN_PLAZA } from "./landmarks";
import { EXTRA_LANDMARKS } from "./landmarks-extended";
import { ALLEY_SIGN_RANGE, planHanoiAlleySigns, type AlleySignPositions } from "./alley-signs";
import { HanoiFlagMapContext } from "./street-flags";

/** Bảng tên công trình: tâm bảng 2,5 m trên vỉa hè, 2 chân cao 2,1 m chạm đất. */
const PLAQUE = { center: 2.5, post: 2.1 } as const;

interface Sign {
  text: string;
  x: number;
  z: number;
  y: number;
  yaw: number;
  w: number;
  h: number;
  plaque: boolean;
  /** biển hiệu cửa hàng/dịch vụ gắn mặt tiền (đỏ chữ vàng) */
  shop?: boolean;
  /** biển tiệm dân trên nhà ống: chỉ số màu nền trong SHOP_COLORS */
  tone?: number;
  /** biển theo khu (district-signs.ts): màu nền/chữ riêng; vertical = biển dọc, chữ xoay 90° */
  bg?: string;
  fg?: string;
  vertical?: boolean;
  alley?: boolean;
  welcomeGate?: boolean;
}

const LANDMARK_NAMES: Record<string, string> = {
  nha_tho_lon: "NHÀ THỜ LỚN HÀ NỘI",
  mua_roi: "NHÀ HÁT MÚA RỐI THĂNG LONG",
  buu_dien: "BƯU ĐIỆN HÀ NỘI",
};

const SHOP_COLORS = [
  { bg: "#1d8a4e", fg: "#ffffff" }, // xanh lá chữ trắng (nhà thuốc)
  { bg: "#c62828", fg: "#ffe066" }, // đỏ chữ vàng (vàng bạc, quán ăn)
  { bg: "#1f56b0", fg: "#ffffff" }, // xanh dương chữ trắng (điện thoại, điện máy)
  { bg: "#f2c230", fg: "#7a1f12" }, // vàng chữ đỏ nâu
  { bg: "#2b2b2b", fg: "#f5d26b" }, // đen chữ vàng (cà phê)
  { bg: "#f4f1ea", fg: "#b3261e" }, // trắng chữ đỏ
  { bg: "#f6ecd2", fg: "#17685f" }, // kem chữ teal (biển hộp đèn showroom)
];

export function planHanoiSigns(map: HanoiMap = HANOI_MAP, alleySignPositions?: AlleySignPositions, hideNamHuongPlaque = false, districtSigns = planDistrictSigns(map)): Sign[] {
  const out: Sign[] = planHanoiAlleySigns(map.roads, alleySignPositions);
  const surfaceAt = map.roads === HANOI_MAP.roads ? hanoiSurfaceAt : indexHanoiStreets(map.roads);
  const signed = new Set<number>();
  const vehicleRoads = map.roads.filter((r) => !isPedestrianPath(r.kind) && r.kind !== "service" && r.line.length > 1);
  const roads = vehicleRoads.filter((r) => r.name);
  const ends = new Map<string, { name: string; p: Point }[]>();
  const key = (p: Point) => `${Math.round(p.x / 3)}:${Math.round(p.y / 3)}`;
  for (const r of roads) for (const p of [r.line[0]!, r.line.at(-1)!]) (ends.get(key(p)) ?? ends.set(key(p), []).get(key(p))!).push({ name: r.name!, p });
  const placed: { name: string; x: number; y: number }[] = [];
  for (const r of roads) {
    for (const [end, next] of [
      [r.line[0]!, r.line[1]!],
      [r.line.at(-1)!, r.line.at(-2)!],
    ] as const) {
      // chỉ cắm biển nơi phố này gặp một phố tên khác (giao lộ thật)
      if (!(ends.get(key(end)) ?? []).some((e) => e.name !== r.name)) continue;
      const len = Math.hypot(next.x - end.x, next.y - end.y);
      if (len < 10) continue;
      const ux = (next.x - end.x) / len,
        uy = (next.y - end.y) / len;
      // cột biển đứng ở mép bó vỉa sát lòng đường, không chạm mặt nhà
      const off = roadWidth(r.kind) / 2 + 0.45;
      const back = roadWidth(r.kind) / 2 + SIDEWALK_WIDTH + 2.5;
      // mặt biển song song với trục phố để người đi dọc phố đọc được từ giao lộ
      const yaw = Math.atan2(ux, uy) + Math.PI / 2;
      const postOffset = -2.2 / 2 - 0.05;
      const cx = Math.cos(yaw),
        sz = Math.sin(yaw);
      const clear = (px: number, py: number) =>
        surfaceAt({ x: px, y: py }) !== "road" &&
        surfaceAt({ x: px + postOffset * cx, y: py - postOffset * sz }) !== "road";
      let x = end.x + ux * back - uy * off,
        y = end.y + uy * back + ux * off;
      for (let d = 0.5; !clear(x, y) && d <= 12; d += 0.5) {
        x = end.x + ux * (back + d) - uy * off;
        y = end.y + uy * (back + d) + ux * off;
      }
      if (!clear(x, y)) continue;
      if (placed.some((p) => p.name === r.name && Math.hypot(p.x - x, p.y - y) < 60)) continue;
      placed.push({ name: r.name!, x, y });
      out.push({ text: r.name!.toUpperCase(), x, z: y, y: HANOI_SURFACE.sidewalk + 2.6, yaw, w: 2.2, h: 0.5, plaque: false });
    }
  }
  const awayFromRoad = (p: Point) => {
    let bestD = Infinity,
      nx = 0,
      ny = -1;
    for (const r of vehicleRoads) {
      for (let i = 1; i < r.line.length; i++) {
        const a = r.line[i - 1]!,
          b = r.line[i]!;
        const vx = b.x - a.x,
          vy = b.y - a.y,
          lenSq = vx * vx + vy * vy;
        if (!lenSq) continue;
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq));
        const dx = p.x - (a.x + vx * t),
          dy = p.y - (a.y + vy * t),
          d = Math.hypot(dx, dy);
        if (d < bestD) {
          bestD = d;
          if (d > 0.05) {
            nx = dx / d;
            ny = dy / d;
          } else {
            const len = Math.sqrt(lenSq);
            nx = vy / len;
            ny = -vx / len;
          }
        }
      }
    }
    return { nx, ny };
  };
  const plaque = (text: string, p: Point, yaw: number, alignRoad = false) => {
    // Đẩy biển ra khỏi lòng đường/mép bó vỉa và căn song song mặt đường (biển ngoài trời) để không cắm cột xuống đường nhựa.
    const { nx, ny } = awayFromRoad(p);
    const finalYaw = alignRoad ? Math.atan2(-nx, -ny) : yaw;
    let pos = alignRoad ? { x: p.x + nx * 1.8, y: p.y + ny * 1.8 } : { ...p };
    const cx = Math.cos(finalYaw),
      sz = Math.sin(finalYaw);
    const hitsRoad = (q: Point) =>
      [-1.55, 0, 1.55].some((o) => hanoiSurfaceAt({ x: q.x + o * cx, y: q.y - o * sz }) === "road");
    for (let step = 0; step < 10 && hitsRoad(pos); step++)
      pos = { x: pos.x + nx * 0.8, y: pos.y + ny * 0.8 };
    out.push({ text, x: pos.x, z: pos.y, y: hanoiFootHeight(pos) + PLAQUE.center, yaw: finalYaw, w: 3.4, h: 0.9, plaque: true });
  };
  for (const l of HANOI_MAP.landmarks ?? []) {
    const name = LANDMARK_NAMES[l.id];
    if (!name) continue;
    const a = (l.angle * Math.PI) / 180;
    const fx = Math.sin(a),
      fz = Math.cos(a);
    const edge = l.d / 2 + 2.2;
    plaque(name, { x: l.x + fx * edge + Math.cos(a) * (l.w / 2 - 2.5), y: l.y + fz * edge - Math.sin(a) * (l.w / 2 - 2.5) }, a);
  }
  const cafe = map.buildings.find(h => h.mappedFacade === "coffee-club");
  if (cafe && cafe.front !== undefined) {
    const a = cafe.outline[cafe.front]!, b = cafe.outline[cafe.front + 1]!;
    const yaw = Math.atan2(a.y - b.y, b.x - a.x);
    const step = (Math.hypot(b.x - a.x, b.y - a.y) - 0.42) / 10;
    const board = (text: string, bay: number, y: number, w: number, h: number, bg: string, fg: string) => {
      const offset = (bay - 4.5) * step;
      out.push({ text, yaw, y, w, h, bg, fg, shop: true, plaque: false,
        x: (a.x + b.x) / 2 + offset * Math.cos(yaw) + Math.sin(yaw),
        z: (a.y + b.y) / 2 - offset * Math.sin(yaw) + Math.cos(yaw) });
    };
    board("HSBC", 0.5, 4.34, 6.8, 1.08, "#f6f4ec", "#272727");
    board("KFC", 2, 4.34, 3.42, 1.12, "#b61920", "#ffffff");
    board("KFC", 2, 7.38, 2.08, 1.86, "#fff8ee", "#b51920");
    board("COFFEE CLUB", 3, 7.3, 3.43, 0.98, "#fffce9", "#195133");
    board("DAO NIU GUO", 3, 5.91, 3.34, 0.93, "#922922", "#fff7dc");
    board("BÁN TRẢ GÓP", 4, 4.34, 3.31, 0.94, "#fff9e8", "#ac2422");
    board("di động việt", 5.5, 4.34, 6.96, 1.08, "#fff9e8", "#81221f");
    board("THU CŨ ĐỔI MỚI", 7, 4.34, 3.34, 0.93, "#fff9e8", "#ac2422");
    board("COFFEE CLUB", 5, 17.3, 11.2, 1.48, "#f7f2de", "#194930");
  }
  // Biển gắn trên diềm, pháp tuyến theo cạnh Ngô Quyền và Tràng Tiền.
  if (map.buildings.some(h => h.mappedFacade === "international")) {
    out.push(
      { text: "INTERNATIONAL CENTRE", x: 457.16, z: 349.05, y: 5.48, yaw: -1.878, w: 7.4, h: 0.72, plaque: false, shop: true, bg: "#302c25", fg: "#fff0cc" },
      { text: "17 NGÔ QUYỀN", x: 457.17, z: 349.06, y: 6.72, yaw: -1.878, w: 3.2, h: 0.57, plaque: false, shop: true, bg: "#3a342a", fg: "#faeace" },
    );
  }
  // tên Tràng Tiền Plaza trên bảng vàng đồng cổng góc (khối dựng riêng, không thuộc landmarks OSM)
  {
    const P = TRANG_TIEN_PLAZA;
    out.push({ text: "TRÀNG TIỀN PLAZA", x: P.x + Math.sin(P.rotY) * P.board.z, z: P.y + Math.cos(P.rotY) * P.board.z,
      y: HANOI_SURFACE.ground + P.board.y, yaw: P.rotY, w: P.board.w, h: P.board.h, plaque: false, shop: true, bg: "#253037", fg: "#ffedbb" });
  }
  for (const l of EXTRA_LANDMARKS) {
    if (!l.sign || (hideNamHuongPlaque && l.id === "dinh_nam_huong")) continue;
    const c = Math.cos(l.rotY),
      s = Math.sin(l.rotY);
    if (l.sign.fascia) {
      out.push({ text: l.name.toUpperCase(), x: l.x + l.sign.dz * s, z: l.y + l.sign.dz * c,
        y: 3.68, yaw: l.rotY, w: 8.4, h: 0.79, plaque: false, shop: true, bg: "#07583f", fg: "#fff4cb" });
      continue;
    }
    plaque(
      l.name.toUpperCase(),
      { x: l.x + l.sign.dx * c + l.sign.dz * s, y: l.y - l.sign.dx * s + l.sign.dz * c },
      l.rotY + l.sign.yaw,
    );
  }
  // Dịch vụ không có công trình riêng chiếm căn nhà mặt phố gần nhất: biển hiệu lớn trên mặt tiền tầng 1
  const OUTDOOR = new Set(["cong_vien", "khu_cau_ca", "ben_tau"]);
  // công trình GLB / img2threejs riêng tự mang biển hiệu 3D nên không gắn thêm biển trùng lên mặt tiền
  const SKIP = new Set<string>(["quang_truong", "van_phong_phuong", ...Object.keys(FUEL_STATIONS), ...SERVICE_BUILDINGS.map((b) => b.code)]);
  plaque("LỐI VÀO SÀN CÂU HỒ GƯƠM", { x: LAKE_BOARDWALK_APPROACH.x - 0.4, y: LAKE_BOARDWALK_APPROACH.y - 2 }, -Math.PI / 2);
  for (const svc of HANOI_SERVICES) {
    if (SKIP.has(svc.code)) continue;
    const name = svc.name.toUpperCase();
    if (OUTDOOR.has(svc.code)) {
      plaque(name, { x: svc.x, y: svc.y }, 0, true);
      continue;
    }
    let best: { d: number; h: (typeof HANOI_MAP.buildings)[number] } | null = null;
    for (const h of map.buildings) {
      if (h.front === undefined || isNhaOngLot(h)) continue;
      const a = h.outline[h.front]!,
        b = h.outline[h.front + 1]!;
      const d = Math.hypot((a.x + b.x) / 2 - svc.x, (a.y + b.y) / 2 - svc.y);
      if (d < 20 && (!best || d < best.d)) best = { d, h };
    }
    if (!best) {
      plaque(name, { x: svc.x, y: svc.y }, 0, true);
      continue;
    }
    const a = best.h.outline[best.h.front!]!,
      b = best.h.outline[best.h.front! + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const ux = (b.x - a.x) / len,
      uy = (b.y - a.y) / len;
    // pháp tuyến ngoài (ra phố), biển nổi 0,3 m trước mặt tiền ở tầng 1
    const nx = uy,
      ny = -ux;
    signed.add(best.h.id);
    out.push({
      text: name,
      x: (a.x + b.x) / 2 + nx * 0.3,
      z: (a.y + b.y) / 2 + ny * 0.3,
      y: 3.35,
      yaw: Math.atan2(nx, ny),
      w: Math.min(len - 0.3, 4.6),
      h: 0.95,
      plaque: false,
      shop: true,
    });
  }
  // biển tiệm theo khu (district-signs.ts): tên đúng nghề từng phố, biển dọc/ngang chồng nhau ở phố cổ, gọn ở phố Pháp
  for (const d of districtSigns)
    out.push({ text: d.text, x: d.x, z: d.z, y: d.y, yaw: d.yaw, w: d.w, h: d.h, plaque: false, shop: true, bg: d.bg, fg: d.fg, vertical: d.vertical });

  // chữ biển bộ nhà ống img2threejs (khối biển trong mẫu chỉ là tấm màu trơn)
  for (const k of hanoiKitLots()) {
    const t = KIT_SIGNS[k.kind]!;
    // mẫu bị giãn sâu theo lô (sz) nên khối biển nhô ra theo; đẩy chữ ra trước thêm 3 cm
    const d = t.z * k.sz + 0.03;
    out.push({ text: t.text, x: k.x + k.nx * d, z: k.y + k.ny * d, y: HANOI_SURFACE.sidewalk + t.y, yaw: Math.atan2(k.nx, k.ny),
      w: t.w * Math.min(k.sx, 1.2), h: t.h, plaque: false, shop: true, tone: k.kind % SHOP_COLORS.length });
  }
  // showroom ô tô tự vẽ biển LED riêng (ServiceBuildings), quán Dì Út mang biển 3D trong npc_quan_an_vat.glb
  const tbDir = Math.atan2(0.991, 0.137);
  plaque("THÁP BÚT – ĐÀI NGHIÊN", { x: THAP_BUT.gate.x + 6, y: THAP_BUT.gate.y + 3.5 }, tbDir);
  const bridgeYaw = Math.atan2(THE_HUC.shore.x - THE_HUC.island.x, THE_HUC.shore.y - THE_HUC.island.y);
  const bridgeEntrance = {
    x: THE_HUC.viewpoint.x + Math.sin(bridgeYaw) * 3.6,
    y: THE_HUC.viewpoint.y + Math.cos(bridgeYaw) * 3.6,
  };
  out.push({
    text: "CẦU THÊ HÚC · ĐỀN NGỌC SƠN", x: bridgeEntrance.x, z: bridgeEntrance.y,
    y: hanoiFootHeight(bridgeEntrance) + 3.02, yaw: bridgeYaw, w: 4.25, h: 0.63,
    plaque: true, welcomeGate: true, bg: "#751f1a", fg: "#ffe3a1",
  });
  plaque("HỒ HOÀN KIẾM", { x: 36, y: -8 }, -Math.PI / 2);
  return out;
}

// Bốn cột giữ atlas biển phố và biển ngõ dưới 4.096 px trên bản đồ Hoàn Kiếm.
const COLS = 4,
  CW = 340,
  RH = 78;

export function* createSignAtlas(texts: string[]) {
  const rows = Math.max(1, Math.ceil(texts.length / COLS));
  const c = document.createElement("canvas");
  const scale = Math.min(Math.max(2, window.devicePixelRatio), 4, 4096 / (COLS * CW), 4096 / (rows * RH));
  c.width = Math.floor(COLS * CW * scale);
  c.height = Math.floor(rows * RH * scale);
  const g = c.getContext("2d")!;
  g.scale(c.width / (COLS * CW), c.height / (rows * RH));
  for (const [i, t] of texts.entries()) {
    yield;
    const x = (i % COLS) * CW,
      y = Math.floor(i / COLS) * RH;
    const plaque = t.startsWith("§");
    const shop = t.startsWith("¤");
    // "£nền|chữ|tên": biển theo khu mang màu riêng
    const own = t.startsWith("£") ? t.slice(1).split("|") : null;
    const tone = own ? { bg: own[0]!, fg: own[1]! } : t.startsWith("¢") ? SHOP_COLORS[Number(t[1])] : undefined;
    const text = own ? own.slice(2).join("|") : tone ? t.slice(2) : plaque || shop ? t.slice(1) : t;
    g.fillStyle = tone ? tone.bg : plaque ? "#5c4630" : shop ? "#b3261e" : "#1f5aa6";
    g.fillRect(x, y, CW, RH);
    g.strokeStyle = plaque || shop || tone?.bg === "#751f1a" ? "#e2c882" : "#ffffff";
    g.lineWidth = 4;
    g.strokeRect(x + 4, y + 4, CW - 8, RH - 8);
    g.fillStyle = tone ? tone.fg : plaque ? "#f3e2b4" : shop ? "#ffd75e" : "#ffffff";
    let size = 34;
    g.font = `700 ${size}px "Segoe UI", Arial, sans-serif`;
    while (g.measureText(text).width > CW - 24 && size > 12) g.font = `700 ${(size -= 1)}px "Segoe UI", Arial, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, x + CW / 2, y + RH / 2 + 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  return { tex, rows };
}

/** toạ độ uv của ô thứ i trong atlas */
function cellUV(i: number, rows: number, u: number, v: number) {
  const col = i % COLS,
    row = Math.floor(i / COLS);
  return [(col + u) / COLS, 1 - (row + 1 - v) / rows] as const;
}

// Vị trí biển chỉ phụ thuộc bản đồ: giữ qua các lần vào lại phố, chỉ dựng lại geometry.
const signPlans = new WeakMap<object, Map<boolean, Sign[]>>();

export const HanoiSigns = memo(function HanoiSigns({
  night = 0,
  districtSigns,
  hideNamHuongPlaque = false,
  onReady,
}: { districtSigns?: DistrictSign[]; night?: number; hideNamHuongPlaque?: boolean; onReady?: () => void }) {
  const map = useContext(HanoiFlagMapContext);
  const [prepared, setPrepared] = useState<{
    map: HanoiMap; hidden: boolean; signs: Sign[]; texts: string[];
    atlas: { tex: THREE.CanvasTexture; rows: number };
  }>();
  useEffect(() => {
    const byMap = signPlans.get(map) ?? signPlans.set(map, new Map()).get(map)!;
    const signs = byMap.get(hideNamHuongPlaque) ?? byMap.set(hideNamHuongPlaque, planHanoiSigns(map, map.alleySignPositions, hideNamHuongPlaque, districtSigns)).get(hideNamHuongPlaque)!;
    const texts = [...new Set(signs.filter((s) => s.text).map(label))];
    const drawing = createSignAtlas(texts);
    let cancel = schedulePreparation(advance);
    function advance() {
      const start = performance.now();
      do {
        const next = drawing.next();
        if (next.done) {
          setPrepared({ map, hidden: hideNamHuongPlaque, signs, texts, atlas: next.value });
          return;
        }
      } while (performance.now() - start < 4);
      cancel = schedulePreparation(advance);
    }
    return () => cancel();
  }, [map, hideNamHuongPlaque, districtSigns]);
  useEffect(() => {
    if (prepared?.map === map && prepared.hidden === hideNamHuongPlaque) onReady?.();
  }, [prepared, map, hideNamHuongPlaque, onReady]);
  if (!prepared?.atlas || prepared.map !== map || prepared.hidden !== hideNamHuongPlaque) return null;
  return <PreparedSigns night={night} signs={prepared.signs} texts={prepared.texts} atlas={prepared.atlas} />;
});

const label = (s: Sign) =>
  (s.bg ? `£${s.bg}|${s.fg ?? "#ffffff"}|` : s.tone !== undefined ? `¢${s.tone}` : s.plaque ? "§" : s.shop ? "¤" : "") + s.text;

function PreparedSigns({ night, signs, texts, atlas: { tex, rows } }: {
  night: number; signs: Sign[]; texts: string[]; atlas: { tex: THREE.CanvasTexture; rows: number };
}) {
  const glow = Math.min(1, Math.max(0, (night - 0.15) / 0.5));
  const built = useMemo(() => {
    const flags = signs.filter((s) => !s.text);
    const faces: THREE.BufferGeometry[] = [];
    const frame: THREE.BufferGeometry[] = [];
    const alleys: { x: number; y: number; z: number; faces: THREE.BufferGeometry; post: THREE.BufferGeometry }[] = [];
    const m = new THREE.Matrix4();
    const tint = (g: THREE.BufferGeometry, color: string) => {
      const geo = g.index ? g.toNonIndexed() : g;
      const c = new THREE.Color(color);
      const col = new Float32Array(geo.getAttribute("position").count * 3);
      for (let i = 0; i < col.length; i += 3) c.toArray(col, i);
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
      geo.deleteAttribute("uv");
      return geo;
    };
    // cột cờ Văn phòng Phường: cán 6 m + lá cờ đỏ sao vàng (vẽ bằng khung vertex color)
    for (const f of flags) {
      m.makeRotationY(f.yaw).setPosition(f.x, HANOI_SURFACE.sidewalk, f.z);
      frame.push(tint(new THREE.CylinderGeometry(0.05, 0.07, 6, 6).translate(0, 3, 0).applyMatrix4(m), "#cfd5db"));
      frame.push(tint(new THREE.BoxGeometry(1.5, 1.0, 0.03).translate(0.78, 5.4, 0).applyMatrix4(m), "#da251d"));
      frame.push(tint(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 5).rotateX(Math.PI / 2).translate(0.78, 5.4, 0).applyMatrix4(m), "#ffcd00"));
    }
    for (const s of signs) {
      if (!s.text) continue;
      const row = texts.indexOf(label(s));
      m.makeRotationY(s.yaw).setPosition(s.x, s.y, s.z);
      const panes: THREE.BufferGeometry[] = [];
      // 2 mặt biển (trước + sau) dùng cùng 1 dòng atlas; mặt sau đã xoay 180° nên giữ nguyên u (lật u = chữ ngược)
      for (const back of s.shop ? [false] : [false, true]) {
        // biển dọc: ô chữ ngang trong atlas dán xoay 90° lên tấm đứng (đọc từ dưới lên như biển dọc phố cổ)
        const q = s.vertical ? new THREE.PlaneGeometry(s.h, s.w).rotateZ(Math.PI / 2) : new THREE.PlaneGeometry(s.w, s.h);
        const uv = q.getAttribute("uv");
        for (let i = 0; i < uv.count; i++) uv.setXY(i, ...cellUV(row, rows, uv.getX(i), uv.getY(i)));
        if (back) q.rotateY(Math.PI);
        q.translate(0, 0, back ? -0.035 : 0.035).applyMatrix4(m);
        panes.push(q);
      }
      if (s.alley) {
        const faces = mergeGeometries(panes)!;
        panes.forEach((pane) => pane.dispose());
        const postTop = s.y - s.h / 2;
        const postHeight = postTop - hanoiFootHeight({ x: s.x, y: s.z });
        const post = new THREE.BoxGeometry(0.07, postHeight, 0.07)
          .translate(s.x, postTop - postHeight / 2, s.z);
        alleys.push({ x: s.x, y: s.y, z: s.z, faces, post });
        continue;
      }
      faces.push(...panes);
      if (s.welcomeGate) {
        const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, pitch = 0) =>
          frame.push(tint(new THREE.BoxGeometry(w, h, d).rotateX(pitch).translate(x, y, z).applyMatrix4(m), color));
        const lacquer = "#9f3227", darkLacquer = "#5e241d", brass = "#caa260";
        box(4.41, 0.79, 0.05, 0, 0, 0, brass);
        box(5.45, 0.2, 0.43, 0, -0.43, 0, darkLacquer);
        box(5.48, 0.22, 0.48, 0, 0.41, 0, darkLacquer);
        for (const x of [-2.49, 2.49]) {
          box(0.42, 3.18, 0.43, x, -1.22, 0, lacquer);
          box(0.64, 0.23, 0.63, x, -2.9, 0, "#686766");
          box(0.52, 0.13, 0.52, x, -2.73, 0, "#86827a");
          box(0.46, 0.11, 0.47, x, 0.15, 0, brass);
          box(0.55, 0.19, 0.53, x, 0.31, 0, darkLacquer);
        }
        for (const side of [-1, 1]) {
          box(5.83, 0.12, 0.88, 0, 0.77, side * 0.4, side < 0 ? "#ab4631" : "#bf5238", side * 0.48);
          box(5.88, 0.11, 0.13, 0, 0.56, side * 0.8, "#853722");
        }
        box(5.94, 0.13, 0.15, 0, 0.99, 0, "#873925");
        continue;
      }
      frame.push(tint(new THREE.BoxGeometry(s.w + 0.06, s.h + 0.06, 0.06).applyMatrix4(m), s.plaque ? "#3e2f22" : s.shop ? "#e2b84a" : "#e8eef5"));
      if (s.shop) continue; // biển hiệu treo trên mặt tiền, không cần cột
      const post = s.plaque ? PLAQUE.post : 2.75;
      for (const px of s.plaque ? [-s.w / 2 + 0.25, s.w / 2 - 0.25] : [-s.w / 2 - 0.05])
        frame.push(
          tint(
            new THREE.CylinderGeometry(0.05, 0.06, post, 6)
              .translate(px, -s.h / 2 - post / 2 + (s.plaque ? 0.05 : 0.45), 0)
              .applyMatrix4(m),
            s.plaque ? "#3e2f22" : "#5d6168",
          ),
        );
    }
    return {
      faces: faces.length ? mergeGeometries(faces) : null,
      frame: frame.length ? mergeGeometries(frame) : null,
      alleys,
      signsMaterial: new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: "#ffffff", emissiveMap: tex }),
      postsMaterial: new THREE.MeshStandardMaterial({ color: "#5d6168", roughness: 0.7 }),
      tex,
    };
  }, [signs, texts, tex, rows]);
  built.signsMaterial.emissiveIntensity = 0.12 + glow * 0.7;
  const alleyGroup = useRef<THREE.Group>(null);
  const localCamera = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    const group = alleyGroup.current;
    if (!group) return;
    group.worldToLocal(camera.getWorldPosition(localCamera));
    built.alleys.forEach(({ x, y, z }, i) => {
      const distanceSquared = (localCamera.x - x) ** 2 + (localCamera.y - y) ** 2 + (localCamera.z - z) ** 2;
      group.children[i]!.visible = distanceSquared <= ALLEY_SIGN_RANGE ** 2;
    });
  });
  useDispose(built, () => {
      built.faces?.dispose();
      built.frame?.dispose();
    built.alleys.forEach(({ faces, post }) => {
      faces.dispose();
      post.dispose();
    });
    built.signsMaterial.dispose();
    built.postsMaterial.dispose();
      built.tex.dispose();
    });
  return (
    <group name="signs" userData={{ hanoiLayer: "signs" }}>
      {built.faces && (
        <mesh geometry={built.faces} material={built.signsMaterial} />
      )}
      <group ref={alleyGroup} name="alley signs" userData={{ hanoiLayer: "alley signs" }}>
        {built.alleys.map(({ x, z, faces, post }) => (
          <group key={`${x}:${z}`} visible={false}>
            <mesh geometry={faces} material={built.signsMaterial} />
            <mesh geometry={post} material={built.postsMaterial} />
          </group>
        ))}
      </group>
      {built.frame && (
        <mesh geometry={built.frame} castShadow>
          <meshStandardMaterial vertexColors roughness={0.7} />
        </mesh>
      )}
    </group>
  );
}
