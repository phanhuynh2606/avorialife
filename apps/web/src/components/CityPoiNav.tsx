"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  FUEL_STATIONS,
  HANOI_MAP,
  HANOI_OFFSET,
  HANOI_PORTALS,
  HANOI_SHOPS,
  THE_HUC,
  TURTLE_TOWER,
  NGOC_SON,
  SERVICE_BUILDING_OBSTACLES,
  isPedestrianPath,
  roadWidth,
  NPCS,
  HANG_HANH,
  POIS,
  SPAWN_POINT,
  WORLD_CONFIG,
  ZONES,
  distance,
  findCityRoute,
  routeLength,
  type HanoiPolygon,
  type PoiDef,
  type Point,
  type Rect,
  type ZoneId,
} from "@avoria/game-config";
import type { GameBridge } from "@avoria/game-client/bridge";
import { computeViewBox, MAP_H, MAP_PAD, MAP_W } from "./city-map-view";
import { GiHouse, GiMagnifyingGlass, GiPadlock, Icon } from "./icons";

export type MapFilter = "all" | "shop" | "rest" | "service";
export type MapMode = "all" | "near";

/** Ảnh 2D isometric dùng chung trên Bản đồ, iPhone và Thẻ công trình (khớp 1:1 với `/icons/poi/<code>.webp`). */
export const POI_IMAGES: Record<string, string> = Object.fromEntries(
  // Cây xăng / trạm sạc chưa có ảnh riêng: dùng chấm màu
  POIS.filter((p) => !(p.code in FUEL_STATIONS) && p.code !== HANG_HANH).map((p) => [p.code, `/icons/poi/${p.code}.webp`]),
);

/** Icon tròn 2D (sinh bằng GPT Image, `/icons/map/`) cho chỗ không vẽ ảnh công trình: minimap, cây xăng/trạm sạc. */
export function mapIcon(code: string) {
  const base = code.split(":").pop()!;
  const key =
    base === "gate" || base === HANG_HANH ? "cong_xom_vuon"
    : base === "seeds" ? "tiem_hat_giong"
    : base === "produce" ? "tram_thu_mua"
    : base.startsWith("cay_xang") ? "cay_xang"
    : base.startsWith("tram_sac") ? "tram_sac"
    : base;
  return `/icons/map/${key}.webp`;
}

/**
 * Đẩy các ghim đứng sát nhau ra cho cách nhau ít nhất `gap` (đơn vị bản đồ); trả vị trí vẽ theo key.
 * ponytail: đẩy cặp O(n²) × 24 vòng, đủ cho ~40 ghim; nhiều hơn thì chia lưới trước.
 */
function spreadPins(pins: readonly { key: string; at: Point }[], gap: number) {
  const pos = pins.map((p) => ({ x: p.at.x, y: p.at.y }));
  for (let it = 0; it < 24; it++) {
    let moved = false;
    for (let i = 0; i < pos.length; i++)
      for (let j = i + 1; j < pos.length; j++) {
        const a = pos[i]!, b = pos[j]!;
        let dx = b.x - a.x, dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d >= gap) continue;
        // trùng hẳn chỗ: tách theo góc cố định để lần nào vẽ cũng ra cùng kết quả
        if (d < 1e-3) { dx = Math.cos(i + j); dy = Math.sin(i + j); d = 1; }
        const push = (gap - d) / 2 / d;
        a.x -= dx * push; a.y -= dy * push;
        b.x += dx * push; b.y += dy * push;
        moved = true;
      }
    if (!moved) break;
  }
  return new Map(pins.map((p, i) => [p.key, pos[i]!]));
}

/** Vạch nối từ chỗ thật tới ghim đã bị đẩy ra (không vẽ khi ghim gần như đứng yên). */
function Leader({ from, to, w }: { from: Point; to: Point; w: number }) {
  if (Math.hypot(to.x - from.x, to.y - from.y) < w * 2) return null;
  return (
    <g pointerEvents="none">
      <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="#1f150a" strokeWidth={w} strokeDasharray={`${w * 2} ${w * 1.5}`} opacity={0.7} />
      <circle cx={from.x} cy={from.y} r={w * 1.6} fill="#1f150a" opacity={0.7} />
    </g>
  );
}

/** Dấu nhiệm vụ nhỏ trên ghim: ❗ có việc nhờ, ✔ xong chờ báo, ★ cốt truyện đang theo. */
function MarkBadge({ at, s, mark }: { at: Point; s: number; mark: string }) {
  const bg = mark === "✔" ? "#3fae4f" : mark === "★" ? "#f2b632" : "#e0452f";
  return (
    <g pointerEvents="none">
      <circle cx={at.x} cy={at.y} r={4.6 * s} fill={bg} stroke="#fff" strokeWidth={1 * s} />
      <text x={at.x} y={at.y + 2.2 * s} textAnchor="middle" fontSize={6 * s} fontWeight="900" fill="#fff">
        {mark === "❗" ? "!" : mark}
      </text>
    </g>
  );
}

/** Huy hiệu tròn: viền màu theo loại + icon; `r` theo đơn vị bản đồ. */
function IconPin({ at, r, ring, href, dim }: { at: Point; r: number; ring: string; href: string; dim?: boolean }) {
  return (
    <g opacity={dim ? 0.6 : 1}>
      <circle cx={at.x} cy={at.y} r={r} fill={ring} stroke="#1f150a" strokeWidth={r * 0.12} />
      <image href={href} x={at.x - r * 0.8} y={at.y - r * 0.8} width={r * 1.6} height={r * 1.6} />
    </g>
  );
}

const SHOP_POIS = new Set([
  "tram_thu_mua",
  "tiem_tien_loi",
  "tiem_hat_giong",
  "cho_troi",
  "tiem_may",
  "tiem_xe_dap",
  "showroom_oto",
]);
const REST_POIS = new Set([
  "tra_da_ba_tu",
  "cong_vien",
  "quan_an_vat",
  "khu_cau_ca",
]);

export function poiCategory(code: string): Exclude<MapFilter, "all"> {
  if (SHOP_POIS.has(code)) return "shop";
  if (REST_POIS.has(code)) return "rest";
  return "service";
}

// Khớp màu trong poiPinColor
const LEGEND = [
  ["#f2a93b", "Mua bán"],
  ["#46b6c9", "Nghỉ chân"],
  ["#a882eb", "Dịch vụ"],
  ["#58c44a", "Cổng về vườn"],
] as const;

function poiPinColor(code: string) {
  if (code === "cong_xom_vuon" || code.endsWith(":gate")) return "#58c44a";
  if (code.endsWith(":seeds") || code.endsWith(":produce")) return "#f2a93b";
  const cat = poiCategory(code);
  if (cat === "shop") return "#f2a93b";
  if (cat === "rest") return "#46b6c9";
  return "#a882eb";
}

export function formatWalkBikeEta(meters: number, level: number) {
  const walkSec = Math.max(1, Math.round(meters / WORLD_CONFIG.walkSpeed));
  const walkText =
    walkSec < 60
      ? `${walkSec} giây đi bộ`
      : `${Math.floor(walkSec / 60)}p${walkSec % 60 ? ` ${walkSec % 60}s` : ""} đi bộ`;
  if (level < WORLD_CONFIG.bicycleMinLevel) return walkText;
  const bikeSec = Math.max(1, Math.round(meters / WORLD_CONFIG.bicycleSpeed));
  return `${walkText} · ${bikeSec}s xe đạp`;
}

// trùng tên biển hiệu 3D (HanoiSigns) nhưng viết thường cho bản đồ
const LANDMARK_LABELS: Record<string, string> = {
  nha_tho_lon: "Nhà Thờ Lớn",
  mua_roi: "Nhà Hát Múa Rối",
  buu_dien: "Bưu Điện Hà Nội",
};

const MINI_ASPECT = 226 / 132;
/** Bản đồ thế giới dọc, khung ngang: zoom để "Toàn khu" lấp đủ bề ngang (rồi bám theo tâm) thay vì để trống 2 bên. */
export const fitWidthZoom = (aspect: number) => Math.max(MAP_W, MAP_H * aspect) / MAP_W;
const MINI_FIT_ZOOM = fitWidthZoom(MINI_ASPECT);
// Ghim/mũi tên tính theo cỡ bản đồ lớn; khung nhỏ chỉ ~230px nên phóng lên cho khỏi còn 1px
const MINI_PIN_SCALE = 3;

// Tên phố (OSM) ghi trên các đoạn đủ dài, cùng tên thì cách nhau ≥ STREET_GAP m; xoay xuôi trái→phải để chữ không lộn ngược
const STREET_GAP = 120;
const STREET_SEGMENTS = HANOI_MAP.roads
  .filter((r) => r.name && r.name !== "Cầu Thê Húc")
  .map((r, i) => {
    const pts = r.line[0]!.x <= r.line.at(-1)!.x ? r.line : [...r.line].reverse();
    return {
      id: `street-${i}`,
      key: r.name!,
      // bỏ chữ "Phố " cho gọn, giống biển tên trên bản đồ du lịch
      name: r.name!.replace(/^Phố /, ""),
      len: routeLength(pts),
      mid: pts[Math.floor(pts.length / 2)]!,
      d: "M " + pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" L "),
    };
  })
  .sort((a, b) => b.len - a.len);

function streetLabels(fontSize: number) {
  const picked: typeof STREET_SEGMENTS = [];
  for (const seg of STREET_SEGMENTS) {
    // ước bề rộng chữ ~0,55 cỡ chữ; chữ không vừa đoạn thì bỏ
    if (seg.name.length * fontSize * 0.55 > seg.len * 0.9) continue;
    if (picked.some((p) => p.key === seg.key && distance(p.mid, seg.mid) < STREET_GAP)) continue;
    picked.push(seg);
  }
  return picked;
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}


function routeArrows(points: readonly Point[], spacing: number) {
  const arrows: { x: number; y: number; deg: number }[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < spacing * 0.65) continue;
    const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    for (let d = spacing * 0.6; d < len - spacing * 0.35; d += spacing) {
      const t = d / len;
      arrows.push({ x: a.x + dx * t, y: a.y + dy * t, deg });
    }
  }
  return arrows;
}

/** Bản đồ 2D minh họa dùng chung cho Minimap góc phải, App Bản Đồ trên iPhone & Bản đồ toàn màn hình. */
export function CityMap2D({
  center,
  zoom,
  aspect = 1.72,
  pos,
  target,
  selected,
  route,
  previewRoute,
  level,
  interactive = false,
  showPoiArt = false,
  showLabels,
  pinScale = 1,
  streetScale = 0,
  pois = POIS,
  extraCourts = [],
  onPickPoi,
  marks = {},
  cluster = false,
  onZoomTo,
}: {
  center: { x: number; y: number };
  zoom: number;
  aspect?: number;
  pos: { x: number; y: number; heading: number };
  target: PoiDef | null;
  selected?: PoiDef | null;
  route: readonly Point[];
  previewRoute?: readonly Point[];
  level: number;
  interactive?: boolean;
  showPoiArt?: boolean;
  showLabels?: boolean;
  pinScale?: number;
  /** Cỡ chữ tên phố theo khung (như pinScale); 0 = không ghi tên phố. */
  streetScale?: number;
  pois?: readonly PoiDef[];
  extraCourts?: readonly Rect[];
  onPickPoi?: (poi: PoiDef) => void;
  marks?: Record<string, string>;
  /** Gộp ghim gần nhau thành vòng có số (bản đồ lớn lúc xem toàn khu) */
  cluster?: boolean;
  onZoomTo?: (at: Point) => void;
}) {
  const vb = computeViewBox(center.x, center.y, zoom, aspect);
  const headingDeg = (-pos.heading * 180) / Math.PI;
  const activePoi = selected ?? target;
  const s = (vb.vw / WORLD_CONFIG.width) * pinScale;
  const activeArrows = useMemo(
    () => (route.length >= 2 ? routeArrows(route, Math.max(10, 22 * s)) : []),
    [route, s],
  );
  const mapPath = (p: HanoiPolygon) =>
    [p.outline, ...(p.holes ?? [])]
      .map((r) => `M ${polyPoints(r)} Z`)
      .join(" ");
  const polyPoints = (pts: readonly Point[]) =>
    pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  const shownPois = pois.filter(
    (p) =>
      zoom >= 4 ||
      (!HANOI_SHOPS.some((sh) => sh.code === p.code) &&
        p.code !== "cong_xom_vuon" &&
        !p.code.endsWith(":tiem_hat_giong") &&
        !p.code.endsWith(":tram_thu_mua")),
  );
  const shownShops = zoom >= 4 ? HANOI_SHOPS : [];
  // Gộp tham lam: ghim cách tâm cụm < 30 đơn vị ghim thì vào cụm; cụm ≥ 2 vẽ thành vòng có số, bấm để phóng tới
  const groups: { at: Point; members: PoiDef[] }[] = [];
  if (cluster)
    for (const p of shownPois) {
      const g = groups.find((c) => Math.hypot(c.at.x - p.at.x, c.at.y - p.at.y) < 30 * s);
      if (g) {
        g.members.push(p);
        const n = g.members.length;
        g.at = { x: g.at.x + (p.at.x - g.at.x) / n, y: g.at.y + (p.at.y - g.at.y) / n };
      } else groups.push({ at: p.at, members: [p] });
    }
  const clusters = groups.filter((g) => g.members.length > 1);
  const clustered = new Set(clusters.flatMap((g) => g.members.map((m) => m.code)));
  const pinPois = cluster ? shownPois.filter((p) => !clustered.has(p.code)) : shownPois;
  // Ảnh công trình cao hơn icon và có tên bên dưới nên cần khoảng cách lớn hơn
  const spot = spreadPins(
    [
      ...HANOI_PORTALS.map((p) => ({ key: p.id, at: p.at })),
      ...shownShops.map((p) => ({ key: `${p.gate}:${p.code}`, at: p.at })),
      ...pinPois.map((p) => ({ key: p.code, at: p.at })),
      ...clusters.map((g, i) => ({ key: `cluster${i}`, at: g.at })),
    ],
    (showPoiArt ? 26 : 18) * s,
  );
  // Tên dài hơn khoảng cách ghim: thử ghi dưới ghim, vướng thì ghi trên, vướng cả 2 thì ẩn (bấm ghim vẫn thấy biển tên)
  const labelY = new Map<string, number>();
  {
    const fs = 6.8 * s;
    const boxes: { key?: string; x0: number; x1: number; y0: number; y1: number }[] = [];
    // ảnh/icon của ghim khác cũng là vật cản cho chữ (bỏ qua ghim của chính tên đó, vốn nằm ngay trên chữ)
    const art = (showPoiArt ? 19 : 13) * s;
    for (const [key, at] of spot)
      boxes.push({ key, x0: at.x - art / 2, x1: at.x + art / 2, y0: at.y - art + 2.5 * s, y1: at.y + 2.5 * s });
    for (const p of pinPois) {
      const at = spot.get(p.code)!;
      const w = (p.name.length * fs * 0.56) / 2;
      for (const y of [at.y + 8.5 * s, at.y - art - 1.5 * s]) {
        const b = { x0: at.x - w, x1: at.x + w, y0: y - fs, y1: y + fs * 0.3 };
        if (boxes.some((o) => o.key !== p.code && b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0)) continue;
        boxes.push(b);
        labelY.set(p.code, y);
        break;
      }
    }
  }

  return (
    <svg
      viewBox={`${vb.x} ${vb.y} ${vb.vw} ${vb.vh}`}
      preserveAspectRatio="xMidYMid slice"
      className="cm-svg"
      aria-label="Bản đồ Hà Nội 2D"
    >
      <rect
        x={0}
        y={0}
        width={WORLD_CONFIG.width}
        height={WORLD_CONFIG.height}
        fill="#e4e2c6"
      />
      <g transform={`translate(${HANOI_OFFSET.x} ${HANOI_OFFSET.y})`}>
        {HANOI_MAP.greenery.map((p) => (
          <path
            key={`g${p.id}`}
            d={mapPath(p)}
            fill="#a8c486"
            fillRule="evenodd"
          />
        ))}
        {HANOI_MAP.water.map((p) => (
          <path
            key={`w${p.id}`}
            d={mapPath(p)}
            fill="#79b3c4"
            fillRule="evenodd"
          />
        ))}
        {HANOI_MAP.roads.map((r) => (
          <polyline
            key={r.id}
            points={polyPoints(r.line)}
            fill="none"
            stroke={isPedestrianPath(r.kind) ? "#efe3c4" : "#fffaf0"}
            strokeWidth={roadWidth(r.kind)}
            strokeLinejoin="round"
          />
        ))}
        {HANOI_MAP.buildings
          .filter((p) => !p.hidden3d)
          .map((p) => (
            <path
              key={`b${p.id}`}
              d={mapPath(p)}
              fill="#cfa682"
              fillRule="evenodd"
            />
          ))}
        <line
          x1={THE_HUC.shore.x}
          y1={THE_HUC.shore.y}
          x2={THE_HUC.island.x}
          y2={THE_HUC.island.y}
          stroke="#b83d2c"
          strokeWidth={6.8}
        />
        {streetScale > 0 && (() => {
          const fs = (7 * vb.vw * streetScale) / WORLD_CONFIG.width;
          const fit = streetLabels(fs);
          return (
            <g pointerEvents="none">
              <defs>
                {fit.map((l) => <path key={l.id} id={l.id} d={l.d} />)}
              </defs>
              {fit.map((l) => (
                <text
                  key={l.id}
                  fontSize={fs}
                  fontWeight="700"
                  fill="#4a3a28"
                  stroke="#fffaf0"
                  strokeWidth={fs * 0.28}
                  paintOrder="stroke"
                  dy={fs * 0.35}
                >
                  <textPath href={`#${l.id}`} startOffset="50%" textAnchor="middle">
                    {l.name}
                  </textPath>
                </text>
              ))}
            </g>
          );
        })()}
        {/* chân nhà công trình img2threejs (ẩn khỏi lớp nhà OSM) + công trình lớn có tên */}
        {SERVICE_BUILDING_OBSTACLES.map((b) => (
          <path key={b.id} d={`M ${polyPoints(b.outline)} Z`} fill="#c98f5c" stroke="#7d5b2d" strokeWidth={0.4} />
        ))}
        {(HANOI_MAP.landmarks ?? []).map((l) => (
          <g key={l.id} transform={`translate(${l.x} ${l.y})`}>
            <rect x={-l.w / 2} y={-l.d / 2} width={l.w} height={l.d} transform={`rotate(${l.angle})`}
              fill="#b9794f" stroke="#6b4325" strokeWidth={0.6} />
            {LANDMARK_LABELS[l.id] && (
              <text y={2 * s} fontSize={6.5 * s} fontWeight="800" fill="#3b2410" stroke="#f5ecd2"
                strokeWidth={1.6 * s} paintOrder="stroke" textAnchor="middle" pointerEvents="none">
                {LANDMARK_LABELS[l.id]}
              </text>
            )}
          </g>
        ))}
        {[TURTLE_TOWER, NGOC_SON].map((p) => (
          <text
            key={p.name}
            x={p.x}
            y={p.y}
            fontSize={6 * s}
            fill="#384b37"
            textAnchor="middle"
          >
            {p.name}
          </text>
        ))}
      </g>
      {HANOI_PORTALS.map((p) => (
        <g key={p.id}>
          <Leader from={p.at} to={spot.get(p.id)!} w={0.6 * s} />
          <IconPin at={spot.get(p.id)!} r={5 * s} ring="#58c44a" href={mapIcon("cong_xom_vuon")} />
        </g>
      ))}
      {shownShops.map((p) => {
        const at = spot.get(`${p.gate}:${p.code}`)!;
        return (
          <g
            key={`${p.gate}:${p.code}`}
            onClick={() => {
              const poi = POIS.find((v) => v.code === p.code);
              if (poi) onPickPoi?.({ ...poi, at: p.at });
            }}
          >
            <title>{POIS.find((v) => v.code === p.code)?.name ?? p.code}</title>
            <Leader from={p.at} to={at} w={0.6 * s} />
            <IconPin at={at} r={4.2 * s} ring="#f2a93b" href={mapIcon(p.code)} />
            {interactive && zoom >= 6 && (
              <text x={at.x} y={at.y + 8 * s} textAnchor="middle" fontSize={5 * s} fontWeight="700" fill="#241608"
                stroke="#f5ecd2" strokeWidth={1.5 * s} paintOrder="stroke" pointerEvents="none">
                {POIS.find((v) => v.code === p.code)?.name ?? p.code}
              </text>
            )}
          </g>
        );
      })}
      {previewRoute &&
        previewRoute.length >= 2 &&
        selected?.code !== target?.code && (
          <polyline
            points={polyPoints(previewRoute)}
            fill="none"
            stroke="#ffd86b"
            strokeWidth={2.8 * s}
            strokeDasharray={`${4.5 * s} ${3 * s}`}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.92}
          />
        )}

      {/* Lộ trình dẫn đường chính thức bám đường phố */}
      {route.length >= 2 && (
        <g pointerEvents="none">
          <polyline
            points={polyPoints(route)}
            fill="none"
            stroke="#13421d"
            strokeWidth={5.2 * s}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polyline
            points={polyPoints(route)}
            fill="none"
            stroke="#49e06c"
            strokeWidth={3 * s}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {activeArrows.map((a, idx) => (
            <polygon
              key={idx}
              transform={`translate(${a.x} ${a.y}) rotate(${a.deg})`}
              points={`${2.6 * s},0 ${-1.7 * s},${-1.9 * s} ${-0.6 * s},0 ${-1.7 * s},${1.9 * s}`}
              fill="#fff7cc"
            />
          ))}
        </g>
      )}

      {/* Các công trình POI (dùng ảnh isometric 3D đặt trực tiếp lên vị trí + vòng chọn) */}
      {extraCourts.map(({ x, y, w, h }) => (
        <rect
          key={`${x}:${y}`}
          x={x}
          y={y}
          width={w}
          height={h}
          rx={1}
          fill="#d8be89"
          stroke="#8b7148"
          strokeWidth={0.7}
        />
      ))}
      {clusters.map((g, i) => {
        const at = spot.get(`cluster${i}`)!;
        const mark = g.members.map((m) => marks[m.code]).find(Boolean);
        return (
          <g key={`cluster${i}`} style={{ cursor: "pointer" }} onClick={(e) => { e.stopPropagation(); onZoomTo?.(g.at); }}>
            <title>{g.members.map((m) => m.name).join(" · ")}</title>
            <circle cx={at.x} cy={at.y} r={9 * s} fill="#fff4dc" stroke="#7d5b2d" strokeWidth={1.6 * s} />
            <text x={at.x} y={at.y + 3.2 * s} textAnchor="middle" fontSize={9 * s} fontWeight="900" fill="#3b2410" pointerEvents="none">
              {g.members.length}
            </text>
            {mark && <MarkBadge at={{ x: at.x + 7 * s, y: at.y - 8 * s }} s={s} mark={mark} />}
          </g>
        );
      })}
      {pinPois.map((p) => {
        const at = spot.get(p.code)!;
        const locked = p.minLevel > level;
        const isSel = activePoi?.code === p.code;
        const fill = locked ? "#7b7467" : poiPinColor(p.code);
        const imgUrl = POI_IMAGES[p.code];
        // ảnh công trình chỉ vẽ ở bản đồ lớn; còn lại (minimap, cây xăng) dùng huy hiệu icon
        const useIcon = !(showPoiArt && imgUrl);
        const artSize = (isSel ? 26 : 19) * s;
        return (
          <g
            key={p.code}
            role={interactive ? "button" : undefined}
            aria-label={interactive ? p.name : undefined}
            tabIndex={interactive ? 0 : undefined}
            style={interactive ? { cursor: "pointer" } : undefined}
            onKeyDown={
              interactive
                ? (e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onPickPoi?.(p);
                    }
                  }
                : undefined
            }
            onClick={
              interactive
                ? (e) => {
                    e.stopPropagation();
                    onPickPoi?.(p);
                  }
                : undefined
            }
          >
            <title>{p.name}</title>
            <Leader from={p.at} to={at} w={0.6 * s} />
            {isSel && (
              <circle
                cx={at.x}
                cy={at.y}
                r={10 * s}
                fill="rgba(255, 226, 82, 0.38)"
                stroke="#ffe252"
                strokeWidth={1.5 * s}
              />
            )}
            {useIcon ? (
              <IconPin at={at} r={(isSel ? 8 : 6.5) * s} ring={fill} href={mapIcon(p.code)} dim={locked} />
            ) : (
              <circle
                cx={at.x}
                cy={at.y}
                r={(isSel ? 5.2 : 3.6) * s}
                fill={fill}
                stroke="#1f150a"
                strokeWidth={1.1 * s}
              />
            )}
            {showPoiArt && imgUrl && (
              <image
                href={imgUrl}
                x={at.x - artSize / 2}
                y={at.y - artSize + 2.5 * s}
                width={artSize}
                height={artSize}
                opacity={locked ? 0.65 : 1}
              />
            )}
            {(showLabels ?? (interactive && zoom >= 1.5)) && !isSel && labelY.has(p.code) && (
              <text
                x={at.x}
                y={labelY.get(p.code)}
                textAnchor="middle"
                fill="#241608"
                stroke="#f5ecd2"
                strokeWidth={2 * s}
                paintOrder="stroke"
                fontSize={6.8 * s}
                fontWeight="800"
                pointerEvents="none"
              >
                {p.name}
              </text>
            )}
            {marks[p.code] && <MarkBadge at={{ x: at.x + 6 * s, y: at.y - (showPoiArt ? 20 : 9) * s }} s={s} mark={marks[p.code]!} />}
          </g>
        );
      })}

      {/* Vị trí & hướng nhìn người chơi */}
      <g transform={`translate(${pos.x} ${pos.y}) rotate(${headingDeg})`}>
        <polygon
          points={`0,${-12 * s} ${5.5 * s},${2 * s} ${-5.5 * s},${2 * s}`}
          fill="rgba(70, 140, 255, 0.5)"
        />
        <circle
          cx={0}
          cy={0}
          r={4.4 * s}
          fill="#2f7bff"
          stroke="#ffffff"
          strokeWidth={1.5 * s}
        />
      </g>

      {/* Biển tên POI đang chọn */}
      {interactive && activePoi && (
        <g
          transform={`translate(${clamp(activePoi.at.x, vb.x + 56 * s, vb.x + vb.vw - 56 * s)} ${Math.max(activePoi.at.y - (showPoiArt ? 24 : 12) * s, vb.y + 13 * s)})`}
          pointerEvents="none"
        >
          <rect
            x={-54 * s}
            y={-10.5 * s}
            width={108 * s}
            height={13.5 * s}
            rx={3.8 * s}
            fill="rgba(34, 24, 12, 0.94)"
            stroke="#f2c454"
            strokeWidth={0.9 * s}
          />
          <text
            x={0}
            y={-1.8 * s}
            textAnchor="middle"
            fill="#fff5dc"
            fontSize={7 * s}
            fontWeight="800"
          >
            {activePoi.name}
          </text>
        </g>
      )}
      <a
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noreferrer"
      >
        <text
          x={vb.x + vb.vw * 0.015}
          y={vb.y + vb.vh - vb.vw * 0.012}
          fontSize={vb.vw * 0.012}
          fill="#364b3c"
        >
          © OpenStreetMap contributors · OpenFreeMap · OpenMapTiles
        </text>
      </a>
    </svg>
  );
}

/**
 * Minimap góc phải + Bản đồ Thành phố phong cách bảng gỗ/minh họa Avoria (khác hẳn bố cục xeomvn.online),
 * đồng bộ trạng thái dẫn đường 2D + 3D với App Bản Đồ trong iPhone.
 */
export function CityPoiNav({
  bridge,
  inCity,
  level = 1,
  initialPos = SPAWN_POINT,
  mapOpen,
  onMapOpenChange,
  targetCode: controlledTarget,
  onTargetCodeChange,
  onReturnFarm,
  onNotice,
  marks = {},
}: {
  bridge: GameBridge;
  inCity: boolean;
  level?: number;
  initialPos?: { x: number; y: number };
  mapOpen: boolean;
  onMapOpenChange: (open: boolean) => void;
  targetCode?: string | null;
  onTargetCodeChange?: (code: string | null) => void;
  onReturnFarm: () => void;
  onNotice?: (msg: string) => void;
  /** Dấu nhiệm vụ trên ghim theo mã POI: ❗ có việc nhờ · ✔ xong chờ báo · ★ cốt truyện đang theo */
  marks?: Record<string, string>;
}) {
  const [miniCollapsed, setMiniCollapsed] = useState(false);
  const [miniMode, setMiniMode] = useState<MapMode>("near");
  const [fullMode, setFullMode] = useState<MapMode>("all");
  const [drawerOpen, setDrawerOpen] = useState(() => typeof window !== "undefined" && window.innerWidth >= 900);
  // thẻ công trình chỉ hiện sau khi người chơi chọn 1 địa điểm (không che bản đồ lúc mới mở)
  const [cardOpen, setCardOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({
    x: WORLD_CONFIG.width / 2,
    y: WORLD_CONFIG.height / 2,
  });
  const [boxAspect, setBoxAspect] = useState(1.78);
  const [filter, setFilter] = useState<MapFilter>("all");
  const [search, setSearch] = useState("");
  const [localTarget, setLocalTarget] = useState<string | null>(null);
  const [selectedCode, setSelectedCode] = useState<string>("cong_xom_vuon");
  const [pos, setPos] = useState({
    x: initialPos.x,
    y: initialPos.y,
    heading: 0,
    riding: false,
  });

  const targetCode =
    controlledTarget !== undefined ? controlledTarget : localTarget;
  const setTargetCode = useCallback(
    (code: string | null) => {
      if (onTargetCodeChange) onTargetCodeChange(code);
      else setLocalTarget(code);
    },
    [onTargetCodeChange],
  );

  const wrapRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    clientX: number;
    clientY: number;
    panX: number;
    panY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    setPos((p) => ({ ...p, x: initialPos.x, y: initialPos.y }));
  }, [initialPos.x, initialPos.y]);

  useEffect(
    () =>
      bridge.onEvent((ev) => {
        if (ev.type === "cityMove") {
          setPos({ x: ev.x, y: ev.y, heading: ev.heading, riding: !!ev.riding });
        }
      }),
    [bridge],
  );

  // Phím tắt M bật/tắt Bản đồ, Esc đóng
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "m" || e.key === "M") {
        onMapOpenChange(!mapOpen);
      } else if (e.key === "Escape" && mapOpen) {
        onMapOpenChange(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mapOpen, onMapOpenChange]);

  useEffect(() => {
    if (!mapOpen) return;
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      const aspect = r.width / r.height;
      setBoxAspect(aspect);
      // không cho nhỏ hơn mức lấp ngang khung (tránh 2 dải đất trống hai bên)
      setZoom((z) => Math.max(z, fitWidthZoom(aspect)));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mapOpen]);

  useEffect(() => {
    if (!inCity) setTargetCode(null);
  }, [inCity, setTargetCode]);

  const npcByCode = useMemo(
    () => new Map(NPCS.map((n) => [n.code, n.name])),
    [],
  );

  const target = targetCode
    ? (POIS.find((p) => p.code === targetCode) ?? null)
    : null;
  const selected =
    POIS.find((p) => p.code === selectedCode) ?? target ?? POIS[0]!;

  useEffect(() => {
    if (!inCity || !target) return;
    if (distance(pos, target.at) <= Math.max(target.radius, 5)) {
      setTargetCode(null);
      onNotice?.(`Đã tới ${target.name}`);
    }
  }, [inCity, target, pos, onNotice, setTargetCode]);

  const posKeyX = pos.x;
  const posKeyY = pos.y;
  const driving = pos.riding;

  const activeRoute = useMemo(() => {
    if (!inCity || !target) return [];
    return findCityRoute({ x: posKeyX, y: posKeyY }, target.at, driving);
  }, [inCity, target, posKeyX, posKeyY, driving]);

  const previewRoute = useMemo(() => {
    if (!mapOpen) return [];
    return findCityRoute({ x: posKeyX, y: posKeyY }, selected.at, driving);
  }, [mapOpen, selected, posKeyX, posKeyY, driving]);

  useEffect(() => {
    bridge.send({ type: "setNavRoute", points: activeRoute });
  }, [bridge, activeRoute]);

  const routeDist =
    activeRoute.length >= 2
      ? Math.round(routeLength(activeRoute))
      : target
        ? Math.round(distance(pos, target.at))
        : 0;
  const selectedDist =
    previewRoute.length >= 2
      ? Math.round(routeLength(previewRoute))
      : Math.round(distance(pos, selected.at));

  const nextWaypoint = activeRoute[1] ?? target?.at ?? pos;
  const arrowDeg = target
    ? ((Math.atan2(nextWaypoint.x - pos.x, -(nextWaypoint.y - pos.y)) +
        pos.heading) *
        180) /
      Math.PI
    : 0;

  const switchMode = useCallback(
    (mode: MapMode, focus?: Point) => {
      setFullMode(mode);
      if (mode === "all") {
        // lấp đủ bề ngang khung (bản đồ dọc): kéo lên/xuống để xem hết, mở ra quanh vị trí mình
        setZoom(fitWidthZoom(boxAspect));
        setPan({ x: WORLD_CONFIG.width / 2, y: pos.y });
      } else {
        setZoom(6);
        setPan(focus ?? { x: pos.x, y: pos.y });
      }
    },
    [pos.x, pos.y, boxAspect],
  );

  const changeZoom = (factor: number) => {
    setZoom((z) => {
      const fit = fitWidthZoom(boxAspect);
      const next = clamp(Number((z * factor).toFixed(2)), fit, 16);
      if (next <= fit * 1.05) setFullMode("all");
      return next;
    });
  };

  const zoneId: ZoneId = pos.x >= 300 ? "z2_ben_sen" : "z1_xom_cho";

  const filteredPois = useMemo(() => {
    const q = search.trim().toLowerCase();
    return POIS.filter((p) => {
      if (filter !== "all" && poiCategory(p.code) !== filter) return false;
      if (!q) return true;
      const npcName = p.npc ? (npcByCode.get(p.npc) ?? "") : "";
      return (
        p.name.toLowerCase().includes(q) ||
        npcName.toLowerCase().includes(q) ||
        ZONES[p.zoneId].name.toLowerCase().includes(q)
      );
    }).sort((a, b) => distance(pos, a.at) - distance(pos, b.at));
  }, [filter, search, npcByCode, pos]);

  const startRoute = (poi: PoiDef) => {
    setSelectedCode(poi.code);
    if (!inCity) {
      onNotice?.("Bước qua cổng sắt ngoài ngõ để ra Phố và bật dẫn đường");
      return;
    }
    setTargetCode(poi.code);
    onMapOpenChange(false);
  };

  const focusPoi = (poi: PoiDef) => {
    setSelectedCode(poi.code);
    setFullMode("near");
    setZoom((z) => Math.max(z, 5.5));
    setPan({ x: poi.at.x, y: poi.at.y });
    setCardOpen(true);
    if (window.innerWidth < 900) setDrawerOpen(false);
  };

  const nearbyPoi = useMemo(() => {
    let best: PoiDef | null = null;
    let bestD = 32;
    for (const p of POIS) {
      const d = distance(pos, p.at);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }, [pos]);

  return (
    <>
      {inCity && (
        <div className="cm-hud">
          <div className="cm-mini-card">
            <div className="cm-mini-head">
              <span className="cm-mini-dot" aria-hidden />
              <div className="cm-mini-title">
                <b>Bản đồ nhỏ</b>
                <small>{nearbyPoi ? nearbyPoi.name : ZONES[zoneId].name}</small>
              </div>
              <button
                type="button"
                className="cm-mini-ic"
                onClick={() => onMapOpenChange(true)}
                title="Mở bản đồ lớn (M)"
                aria-label="Mở bản đồ lớn"
              >
                ⤢
              </button>
              <button
                type="button"
                className="cm-mini-ic"
                onClick={() => setMiniCollapsed((c) => !c)}
                title={miniCollapsed ? "Mở bản đồ nhỏ" : "Thu gọn bản đồ nhỏ"}
                aria-label={
                  miniCollapsed ? "Mở bản đồ nhỏ" : "Thu gọn bản đồ nhỏ"
                }
              >
                {miniCollapsed ? "⌄" : "⌃"}
              </button>
            </div>

            {!miniCollapsed && (
              <>
                <div
                  className="cm-mini"
                  role="button"
                  tabIndex={0}
                  aria-label="Mở bản đồ thành phố"
                  onClick={() => onMapOpenChange(true)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ")
                      onMapOpenChange(true);
                  }}
                >
                  <CityMap2D
                    center={pos}
                    marks={marks}
                    zoom={miniMode === "near" ? 5.5 : MINI_FIT_ZOOM}
                    aspect={MINI_ASPECT}
                    pos={pos}
                    target={target}
                    route={activeRoute}
                    level={level}
                    showLabels={false}
                    pinScale={MINI_PIN_SCALE}
                    streetScale={miniMode === "near" ? 3.4 : 0}
                  />
                  <button
                    type="button"
                    className="cm-mini-mode"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMiniMode((m) => (m === "near" ? "all" : "near"));
                    }}
                    title="Đổi chế độ Quanh tôi / Toàn khu"
                  >
                    {miniMode === "near" ? "Quanh tôi" : "Toàn khu"}
                  </button>
                </div>
                <div className="cm-mini-foot">
                  Vị trí của bạn · Bắc ở phía trên
                </div>
              </>
            )}
          </div>

          <div className="cm-hud-acts">
            <button
              type="button"
              className="gpn-btn sm alt city-nav-btn"
              onClick={() => onMapOpenChange(true)}
            >
              <Icon.map /> Bản đồ (M)
            </button>
            <button
              type="button"
              className="gpn-btn sm city-nav-btn"
              onClick={onReturnFarm}
            >
              <GiHouse aria-hidden /> Về vườn
            </button>
          </div>

          {target && (
            <div className="cm-route-card" role="status">
              <span
                aria-hidden
                className="city-nav-arrow"
                style={{ transform: `rotate(${arrowDeg}deg)` }}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                >
                  <path d="M12 3l7.5 14.5-7.5-3.5-7.5 3.5z" />
                </svg>
              </span>
              <div className="cm-route-txt">
                <b>{target.name}</b>
                <small className="num">
                  Còn {routeDist} m · {formatWalkBikeEta(routeDist, level)}
                </small>
              </div>
              <button
                type="button"
                className="cm-route-x"
                onClick={() => setTargetCode(null)}
                aria-label="Hủy chỉ đường"
              >
                ✕
              </button>
            </div>
          )}
        </div>
      )}

      {mapOpen &&
        createPortal(
          <div
            className="cm-overlay"
            onClick={(e) => {
              if (e.target === e.currentTarget) onMapOpenChange(false);
            }}
          >
            <div
              className={`cm-dialog${fullMode === "all" && zoom <= fitWidthZoom(boxAspect) * 1.05 ? " cm-overview" : ""}`}
              role="dialog"
              aria-modal="true"
              aria-label="Bản đồ Avoria Life"
            >
              {/* Thanh đầu bản đồ gọn gàng + bộ lọc nổi phía trên */}
              <header className="cm-head">
                <div className="cm-head-title">
                  <span className="cm-head-ic">
                    <Icon.map />
                  </span>
                  <div>
                    <h2>Bản đồ Làng & Phố Avoria</h2>
                    <small>
                      {ZONES[zoneId].name} · Chạm công trình để xem lộ trình
                    </small>
                  </div>
                </div>

                <div className="cm-head-search">
                  <GiMagnifyingGlass aria-hidden />
                  <input
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      if (e.target.value.trim()) setDrawerOpen(true);
                    }}
                    placeholder="Tìm quán, NPC…"
                  />
                  {search && (
                    <button
                      type="button"
                      className="cm-search-clear"
                      onClick={() => setSearch("")}
                      aria-label="Xóa tìm kiếm"
                    >
                      ✕
                    </button>
                  )}
                </div>

                <div className="cm-filters">
                  {(
                    [
                      ["all", "Tất cả"],
                      ["shop", "Cửa hàng"],
                      ["rest", "Ăn & Nghỉ"],
                      ["service", "Dịch vụ"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={filter === id ? "active" : ""}
                      onClick={() => {
                        setFilter(id);
                        setDrawerOpen(true);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  className={`cm-drawer-tgl${drawerOpen ? " open" : ""}`}
                  onClick={() => setDrawerOpen((o) => !o)}
                >
                  Danh sách ({filteredPois.length})
                </button>

                <button
                  type="button"
                  className="gpn-x cm-close"
                  onClick={() => onMapOpenChange(false)}
                  aria-label="Đóng bản đồ"
                >
                  ✕
                </button>
              </header>

              {/* Sân khấu bản đồ rộng 100%, ngăn kéo danh sách chỉ trượt ra khi cần */}
              <div className="cm-stage">
                <div
                  ref={wrapRef}
                  className="cm-canvas-wrap"
                  onWheel={(e) => {
                    e.preventDefault();
                    changeZoom(e.deltaY < 0 ? 1.25 : 0.8);
                  }}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    dragRef.current = {
                      clientX: e.clientX,
                      clientY: e.clientY,
                      panX: pan.x,
                      panY: pan.y,
                      moved: false,
                    };
                  }}
                  onPointerMove={(e) => {
                    const d = dragRef.current;
                    const box = wrapRef.current?.getBoundingClientRect();
                    if (!d || !box || box.width <= 0) return;
                    const dx = e.clientX - d.clientX;
                    const dy = e.clientY - d.clientY;
                    // chỉ giữ con trỏ khi đã kéo thật: giữ từ lúc nhấn thì click rơi vào khung, ghim không nhận
                    if (!d.moved && Math.hypot(dx, dy) > 4) {
                      d.moved = true;
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }
                    if (!d.moved) return;
                    const vb = computeViewBox(d.panX, d.panY, zoom, boxAspect);
                    const scale = box.width / vb.vw;
                    setPan({
                      // kéo được tới cả phần lề quanh bản đồ (MAP_PAD) để thấy ghim sát mép
                      x:
                        vb.vw >= MAP_W
                          ? WORLD_CONFIG.width / 2
                          : clamp(d.panX - dx / scale, vb.vw / 2 - MAP_PAD, WORLD_CONFIG.width + MAP_PAD - vb.vw / 2),
                      y:
                        vb.vh >= MAP_H
                          ? WORLD_CONFIG.height / 2
                          : clamp(d.panY - dy / scale, vb.vh / 2 - MAP_PAD, WORLD_CONFIG.height + MAP_PAD - vb.vh / 2),
                    });
                  }}
                  onPointerUp={() => {
                    setTimeout(() => {
                      dragRef.current = null;
                    }, 0);
                  }}
                  onPointerCancel={() => {
                    dragRef.current = null;
                  }}
                >
                  <CityMap2D
                    center={pan}
                    zoom={zoom}
                    aspect={boxAspect}
                    pos={pos}
                    target={target}
                    selected={selected}
                    route={activeRoute}
                    previewRoute={previewRoute}
                    level={level}
                    interactive
                    showPoiArt
                    streetScale={zoom >= 2 ? 1 : 0}
                    marks={marks}
                    cluster={fullMode === "all"}
                    onZoomTo={(at) => {
                      setFullMode("near");
                      setZoom((z) => Math.max(z * 2.2, 4));
                      setPan(at);
                    }}
                    onPickPoi={(p) => {
                      if (dragRef.current?.moved) return;
                      setSelectedCode(p.code);
                      setCardOpen(true);
                    }}
                  />
                </div>
                <ul className="cm-legend" aria-label="Chú thích màu địa điểm">
                  {LEGEND.map(([color, label]) => (
                    <li key={label}><i style={{ background: color }} />{label}</li>
                  ))}
                </ul>

                {/* Ngăn kéo danh sách nổi bên trái khi bật */}
                {drawerOpen && (
                  <aside className="cm-drawer">
                    <div className="cm-drawer-head">
                      <b>Địa điểm ({filteredPois.length})</b>
                      <button
                        type="button"
                        onClick={() => setDrawerOpen(false)}
                        aria-label="Ẩn danh sách"
                      >
                        ✕
                      </button>
                    </div>
                    <div className="cm-items">
                      {filteredPois.length === 0 ? (
                        <div className="gpn-empty">
                          Không tìm thấy địa điểm phù hợp.
                        </div>
                      ) : (
                        filteredPois.map((p) => {
                          const d = Math.round(distance(pos, p.at));
                          const active = selected.code === p.code;
                          const locked = p.minLevel > level;
                          const routingHere = target?.code === p.code;
                          const img = POI_IMAGES[p.code];
                          return (
                            <button
                              key={p.code}
                              type="button"
                              className={`cm-item${active ? " active" : ""}${locked ? " locked" : ""}`}
                              onClick={() => focusPoi(p)}
                            >
                              {img ? (
                                <img
                                  src={img}
                                  alt=""
                                  className="cm-item-img"
                                  draggable={false}
                                />
                              ) : (
                                <i
                                  className="cm-dot"
                                  style={{ background: poiPinColor(p.code) }}
                                />
                              )}
                              <div className="cm-item-txt">
                                <strong>{marks[p.code] && <b className="cm-mark">{marks[p.code]}</b>}{p.name}</strong>
                                <small>
                                  {ZONES[p.zoneId].name}
                                  {p.npc
                                    ? ` · ${npcByCode.get(p.npc) ?? ""}`
                                    : ""}
                                  {locked ? ` · Mở Lv ${p.minLevel}` : ""}
                                </small>
                              </div>
                              <span
                                className={`cm-item-dist num${routingHere ? " routing" : ""}`}
                              >
                                {locked && <GiPadlock aria-hidden />}
                                {routingHere ? "Đang dẫn" : `${d} m`}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </aside>
                )}

                {/* Thẻ công trình đang chọn: nổi giữa phía trên, chỉ khi đã bấm chọn địa điểm */}
                {cardOpen && <div className="cm-poi-card">
                  {POI_IMAGES[selected.code] && (
                    <img
                      src={POI_IMAGES[selected.code]}
                      alt={selected.name}
                      className="cm-poi-thumb"
                      draggable={false}
                    />
                  )}
                  <div className="cm-poi-meta">
                    <div className="cm-poi-plaque">
                      <strong>{selected.name}</strong>
                      <span className="cm-zone-tag">
                        {ZONES[selected.zoneId].name}
                      </span>
                    </div>
                    <small className="num">
                      Theo đường phố {selectedDist} m (
                      {formatWalkBikeEta(selectedDist, level)})
                      {selected.npc
                        ? ` · ${npcByCode.get(selected.npc) ?? ""}`
                        : ""}
                    </small>
                  </div>
                  <div className="cm-poi-act">
                    {target?.code === selected.code ? (
                      <button
                        type="button"
                        className="gpn-btn sm danger"
                        onClick={() => setTargetCode(null)}
                      >
                        Hủy chỉ đường
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="gpn-btn sm"
                        onClick={() => startRoute(selected)}
                      >
                        Chỉ đường
                      </button>
                    )}
                    <button type="button" className="gpn-x sm" aria-label="Đóng thẻ" onClick={() => setCardOpen(false)}>✕</button>
                  </div>
                </div>}

                {/* Thanh điều khiển góc dưới phải: chế độ, zoom, tỷ lệ */}
                <div className="cm-ctrl-pill">
                  <span className="cm-ctrl-north">↑ Bắc</span>
                  <button
                    type="button"
                    className={fullMode === "all" ? "on" : ""}
                    onClick={() => switchMode("all")}
                    title="Xem toàn khu"
                  >
                    Toàn khu
                  </button>
                  <button
                    type="button"
                    className={fullMode === "near" ? "on" : ""}
                    onClick={() => switchMode("near")}
                    title="Về vị trí của tôi"
                  >
                    ⌖ Quanh tôi
                  </button>
                  <span className="cm-ctrl-sep" />
                  <button
                    type="button"
                    onClick={() => changeZoom(1.35)}
                    aria-label="Phóng to"
                    title="Phóng to"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() => changeZoom(1 / 1.35)}
                    aria-label="Thu nhỏ"
                    title="Thu nhỏ"
                  >
                    −
                  </button>
                  <span className="cm-ctrl-scale num">
                    {(zoom / fitWidthZoom(boxAspect)).toFixed(1)}×
                  </span>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
