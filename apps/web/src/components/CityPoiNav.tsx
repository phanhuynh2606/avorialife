"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AVORIA_ROAD_NETWORK,
  BUILDINGS,
  CITY_DISTRICTS,
  CITY_PARK,
  CITY_SCENERY,
  CITY_SPACES,
  CITY_TREES,
  COURTYARD_BENCHES,
  MARKET_STALLS,
  NPCS,
  PARK_BENCHES,
  PIER,
  POIS,
  ROADS,
  SPAWN_POINT,
  WORLD_CONFIG,
  ZONES,
  distance,
  findCityRoute,
  routeLength,
  type PoiDef,
  type Point,
  type Rect,
  type ZoneId,
} from "@avoria/game-config";
import type { GameBridge } from "@avoria/game-client/bridge";
import { GiHouse, GiMagnifyingGlass, GiPadlock, Icon } from "./icons";

export type MapFilter = "all" | "shop" | "rest" | "service";
export type MapMode = "all" | "near";

/** Ảnh 2D isometric dùng chung trên Bản đồ, iPhone và Thẻ công trình (khớp 1:1 với `/icons/poi/<code>.webp`). */
export const POI_IMAGES: Record<string, string> = Object.fromEntries(
  POIS.map((p) => [p.code, `/icons/poi/${p.code}.webp`]),
);

// Cụm ảnh trang trí rìa bản đồ (ngoài trục đường & nhà dân) để bản đồ sinh động như map nông trại
const EDGE_SCENERY: {
  x: number;
  y: number;
  w: number;
  h: number;
  href: string;
}[] = [
  {
    x: 16,
    y: -26,
    w: 28,
    h: 28,
    href: "/xomfarm/icons/atlas_sliced/buildings/scenery_treeline_lush.webp",
  },
  {
    x: 108,
    y: -24,
    w: 24,
    h: 24,
    href: "/xomfarm/icons/atlas_sliced/buildings/scenery_bamboo_cluster.webp",
  },
  {
    x: 245,
    y: -25,
    w: 26,
    h: 26,
    href: "/xomfarm/icons/atlas_sliced/buildings/scenery_treeline_lush.webp",
  },
  {
    x: 348,
    y: -24,
    w: 24,
    h: 24,
    href: "/xomfarm/icons/atlas_sliced/buildings/scenery_flower_patch.webp",
  },
  {
    x: 472,
    y: -26,
    w: 28,
    h: 28,
    href: "/xomfarm/icons/atlas_sliced/buildings/scenery_treeline_lush.webp",
  },
  {
    x: 562,
    y: -24,
    w: 24,
    h: 24,
    href: "/xomfarm/icons/atlas_sliced/buildings/scenery_bamboo_cluster.webp",
  },
  {
    x: 28,
    y: 160,
    w: 26,
    h: 26,
    href: "/xomfarm/icons/atlas_sliced/buildings/scenery_treeline_lush.webp",
  },
  {
    x: 112,
    y: 161,
    w: 22,
    h: 22,
    href: "/xomfarm/icons/atlas_sliced/buildings/scenery_flower_patch.webp",
  },
  {
    x: 264,
    y: 160,
    w: 24,
    h: 24,
    href: "/xomfarm/icons/atlas_sliced/buildings/scenery_bamboo_cluster.webp",
  },
  {
    x: 392,
    y: 147,
    w: 24,
    h: 24,
    href: "/xomfarm/icons/atlas_sliced/buildings/deco_thuyen_hoa.webp",
  },
  {
    x: 552,
    y: 149,
    w: 22,
    h: 22,
    href: "/xomfarm/icons/atlas_sliced/buildings/deco_thuyen_hoa.webp",
  },
  {
    x: -26,
    y: 66,
    w: 26,
    h: 26,
    href: "/xomfarm/icons/atlas_sliced/buildings/scenery_treeline_lush.webp",
  },
  {
    x: 604,
    y: 52,
    w: 24,
    h: 24,
    href: "/xomfarm/icons/atlas_sliced/buildings/scenery_bamboo_cluster.webp",
  },
  {
    x: 263,
    y: 64.5,
    w: 10,
    h: 10,
    href: "/icons/poi/hoa_sua.webp",
  },
  {
    x: 327,
    y: 64.5,
    w: 10,
    h: 10,
    href: "/icons/poi/hoa_sua.webp",
  },
  {
    x: 492,
    y: 78,
    w: 16,
    h: 16,
    href: "/icons/props/prop_sugarcane.webp",
  },
];

const SHOP_POIS = new Set([
  "tram_thu_mua",
  "tiem_tien_loi",
  "tiem_hat_giong",
  "cho_troi",
  "tiem_may",
  "tiem_xe_dap",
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

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function computeViewBox(
  centerX: number,
  centerY: number,
  zoom: number,
  aspect: number,
) {
  const vw = WORLD_CONFIG.width / zoom;
  const vh = vw / Math.max(0.6, aspect);
  const x =
    vw >= WORLD_CONFIG.width
      ? WORLD_CONFIG.width / 2 - vw / 2
      : clamp(centerX - vw / 2, 0, WORLD_CONFIG.width - vw);
  const y =
    vh >= WORLD_CONFIG.height
      ? WORLD_CONFIG.height / 2 - vh / 2
      : clamp(centerY - vh / 2, 0, WORLD_CONFIG.height - vh);
  return { x, y, vw, vh };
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
  pinScale = 1,
  pois = POIS,
  extraCourts = [],
  onPickPoi,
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
  pinScale?: number;
  pois?: readonly PoiDef[];
  extraCourts?: readonly Rect[];
  onPickPoi?: (poi: PoiDef) => void;
}) {
  const vb = computeViewBox(center.x, center.y, zoom, aspect);
  const headingDeg = (-pos.heading * 180) / Math.PI;
  const activePoi = selected ?? target;
  const s = (vb.vw / WORLD_CONFIG.width) * pinScale;
  const activeArrows = useMemo(
    () => (route.length >= 2 ? routeArrows(route, Math.max(10, 22 * s)) : []),
    [route, s],
  );
  const polyPoints = (pts: readonly Point[]) =>
    pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  return (
    <svg
      viewBox={`${vb.x} ${vb.y} ${vb.vw} ${vb.vh}`}
      preserveAspectRatio="xMidYMid slice"
      className="cm-svg"
      aria-label="Bản đồ Avoria 2D"
    >
      {/* Đồng cỏ vùng quê quanh rìa & đất nền thị trấn */}
      <rect x={-300} y={-260} width={1200} height={680} fill="#9eb976" />
      <rect
        x={0}
        y={0}
        width={WORLD_CONFIG.width}
        height={WORLD_CONFIG.height}
        fill="#d5caaa"
        stroke="#82704a"
        strokeWidth={1.2 * s}
      />

      {/* Phân khu và sân chung lấy từ mặt bằng thật, không vẽ vùng giả quanh icon. */}
      {CITY_DISTRICTS.map((district) => (
        <rect
          key={district.code}
          x={district.rect.x}
          y={district.rect.y}
          width={district.rect.w}
          height={district.rect.h}
          fill={
            district.character === "commercial"
              ? "#cbc5b3"
              : district.character === "market"
                ? "#d0b496"
                : district.character === "riverside"
                  ? "#c5c8aa"
                  : "#d6c6a5"
          }
        />
      ))}
      {CITY_SPACES.map((space) => (
        <rect
          key={space.code}
          x={space.rect.x}
          y={space.rect.y}
          width={space.rect.w}
          height={space.rect.h}
          fill={
            space.kind === "garden"
              ? "#9db67b"
              : space.kind === "market"
                ? "#b58e70"
                : space.kind === "promenade"
                  ? "#b7b3a6"
                  : "#e3d5ba"
          }
          stroke="#b7a68d"
          strokeWidth={0.3}
          rx={0.5}
        />
      ))}
      {/* Mảng xanh Công viên & nền gạch Quảng trường */}
      <rect
        x={CITY_PARK.x}
        y={CITY_PARK.y}
        width={CITY_PARK.w}
        height={CITY_PARK.h}
        rx={6}
        fill="#a3ca7d"
        opacity={0.9}
      />
      <circle
        cx={520}
        cy={80}
        r={20}
        fill="#ded4ba"
        stroke="#b6a982"
        strokeWidth={0.8 * s}
      />

      {/* Sông Bến Sen kéo dài tới mép Nam */}
      <rect x={360} y={156} width={540} height={115} fill="#4b9fb5" rx={3} />
      <path
        d="M360 159 Q390 156 430 159 T510 159 T590 159"
        fill="none"
        stroke="rgba(225, 249, 255, 0.38)"
        strokeWidth={0.8 * s}
      />
      <rect
        x={PIER.x}
        y={PIER.y}
        width={PIER.w}
        height={PIER.h}
        fill="#8b5e34"
      />

      {/* Nhãn phân khu */}
      <text
        x={150}
        y={17}
        textAnchor="middle"
        fill="rgba(74, 54, 24, 0.45)"
        fontSize={Math.max(5.5, 10.5 * s)}
        fontWeight="900"
      >
        XÓM CHỢ
      </text>
      <text
        x={450}
        y={17}
        textAnchor="middle"
        fill="rgba(74, 54, 24, 0.45)"
        fontSize={Math.max(5.5, 10.5 * s)}
        fontWeight="900"
      >
        TRUNG TÂM BẾN SEN
      </text>

      <line
        x1={300}
        y1={0}
        x2={300}
        y2={WORLD_CONFIG.height}
        stroke="#8d7e5a"
        strokeWidth={1.1 * s}
        strokeDasharray="4 4"
      />

      {/* Lòng đường & vạch tim */}
      {AVORIA_ROAD_NETWORK.corridors.map(({ sidewalkBounds: r }, i) => (
        <rect
          key={`sidewalk-${i}`}
          x={r.x}
          y={r.y}
          width={r.w}
          height={r.h}
          fill="#e2d5b9"
          rx={1}
        />
      ))}
      {ROADS.map((r, i) => (
        <rect
          key={i}
          x={r.x}
          y={r.y}
          width={r.w}
          height={r.h}
          fill="#68645d"
          rx={1}
        />
      ))}
      {AVORIA_ROAD_NETWORK.corridors
        .filter((road) => road.markedCenter)
        .map(({ from, to }) => (
          <line
            key={from.y}
            x1={from.x + 4}
            y1={from.y}
            x2={to.x - 4}
            y2={to.y}
            stroke="rgba(255, 240, 195, 0.36)"
            strokeWidth={0.7 * s}
            strokeDasharray="6 6"
          />
        ))}
      {AVORIA_ROAD_NETWORK.crosswalks.map(({ x, y, w, h }) => (
        <rect
          key={`${x}:${y}`}
          x={x}
          y={y}
          width={w}
          height={h}
          fill="#e2d5b9"
          opacity={0.65}
        />
      ))}

      {/* Các sạp và vòng ghế thể hiện đúng tổ chức của chợ/công viên. */}
      {MARKET_STALLS.map((stall, i) => (
        <rect
          key={`stall-${i}`}
          x={stall.x - 1.4}
          y={stall.y - 1.1}
          width={2.8}
          height={2.2}
          fill={i % 2 ? "#b66948" : "#cba75e"}
        />
      ))}
      {PARK_BENCHES.map((bench, i) => (
        <circle
          key={`bench-${i}`}
          cx={bench.x}
          cy={bench.y}
          r={0.8}
          fill="#9d947d"
        />
      ))}
      {COURTYARD_BENCHES.map((bench, i) => (
        <rect
          key={`court-bench-${i}`}
          x={bench.x - 0.9}
          y={bench.y - 0.3}
          width={1.8}
          height={0.6}
          fill="#8b6c49"
        />
      ))}
      {CITY_SCENERY.treesEnabled &&
        CITY_TREES.map((tree, i) => (
          <circle
            key={`tree-${i}`}
            cx={tree.x}
            cy={tree.y}
            r={2.2}
            fill="#5fa848"
          />
        ))}

      {/* Khối nhà dân & nhà POI trên trục đường */}
      {BUILDINGS.map((b, i) => (
        <g key={i}>
          <rect
            x={b.rect.x}
            y={b.rect.y}
            width={b.rect.w}
            height={b.rect.h}
            rx={1.5}
            fill={b.poi ? "#df9e42" : "#b5a47d"}
            stroke={b.poi ? "#693e14" : "#877654"}
            strokeWidth={0.85 * s}
          />
          <line
            x1={
              b.rect.x +
              (b.face === "e" || b.face === "w" ? b.rect.w * 0.45 : 2)
            }
            y1={
              b.rect.y +
              (b.face === "e" || b.face === "w" ? 2 : b.rect.h * 0.45)
            }
            x2={
              b.rect.x +
              (b.face === "e" || b.face === "w"
                ? b.rect.w * 0.45
                : b.rect.w - 2)
            }
            y2={
              b.rect.y +
              (b.face === "e" || b.face === "w"
                ? b.rect.h - 2
                : b.rect.h * 0.45)
            }
            stroke={
              b.poi ? "rgba(255, 238, 195, 0.55)" : "rgba(92, 74, 48, 0.32)"
            }
            strokeWidth={0.75 * s}
          />
        </g>
      ))}

      {zoom >= 1.8 &&
        CITY_DISTRICTS.map((district) => (
          <text
            key={`district-${district.code}`}
            x={district.labelAt.x}
            y={district.labelAt.y}
            textAnchor="middle"
            fontSize={Math.max(2.5, 4 * s)}
            fontWeight="700"
            fill="#6d5b43"
            stroke="#eadfc7"
            strokeWidth={0.8 * s}
            paintOrder="stroke"
            pointerEvents="none"
          >
            {district.name}
          </text>
        ))}

      {/* Ảnh cảnh quan rìa bản đồ (cây, khóm tre, khóm hoa, thuyền hoa) */}
      {showPoiArt &&
        EDGE_SCENERY.map((sc, idx) => (
          <image
            key={idx}
            href={sc.href}
            x={sc.x}
            y={sc.y}
            width={sc.w}
            height={sc.h}
            pointerEvents="none"
            opacity={0.95}
          />
        ))}

      {/* Xem trước tuyến đường tới POI đang chọn */}
      {previewRoute &&
        previewRoute.length >= 2 &&
        selected?.code !== target?.code && (
          <polyline
            points={polyPoints(previewRoute)}
            fill="none"
            stroke="#ffd86b"
            strokeWidth={Math.max(1.4, 2.8 * s)}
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
            strokeWidth={Math.max(2.6, 5.2 * s)}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polyline
            points={polyPoints(route)}
            fill="none"
            stroke="#49e06c"
            strokeWidth={Math.max(1.5, 3 * s)}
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
      {pois.map((p) => {
        const locked = p.minLevel > level;
        const isSel = activePoi?.code === p.code;
        const fill = locked ? "#7b7467" : poiPinColor(p.code);
        const imgUrl = POI_IMAGES[p.code];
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
            {isSel && (
              <circle
                cx={p.at.x}
                cy={p.at.y}
                r={10 * s}
                fill="rgba(255, 226, 82, 0.38)"
                stroke="#ffe252"
                strokeWidth={1.5 * s}
              />
            )}
            <circle
              cx={p.at.x}
              cy={p.at.y}
              r={(isSel ? 5.2 : 3.6) * s}
              fill={fill}
              stroke="#1f150a"
              strokeWidth={1.1 * s}
            />
            {showPoiArt && imgUrl && (
              <image
                href={imgUrl}
                x={p.at.x - artSize / 2}
                y={p.at.y - artSize + 2.5 * s}
                width={artSize}
                height={artSize}
                opacity={locked ? 0.65 : 1}
              />
            )}
            {interactive && zoom >= 1.6 && !isSel && (
              <text
                x={p.at.x}
                y={p.at.y + 8.5 * s}
                textAnchor="middle"
                fill="#241608"
                stroke="#f5ecd2"
                strokeWidth={2 * s}
                paintOrder="stroke"
                fontSize={Math.max(4, 6.8 * s)}
                fontWeight="800"
                pointerEvents="none"
              >
                {p.name}
              </text>
            )}
          </g>
        );
      })}

      {/* Vị trí & hướng nhìn người chơi */}
      <g transform={`translate(${pos.x} ${pos.y}) rotate(${headingDeg})`}>
        <polygon
          points={`0,${-12 * s} ${5.5 * s},${2 * s} ${-5.5 * s},${2 * s}`}
          fill="rgba(120, 235, 130, 0.55)"
        />
        <circle
          cx={0}
          cy={0}
          r={4.4 * s}
          fill="#49db5c"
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
            fontSize={Math.max(4, 7 * s)}
            fontWeight="800"
          >
            {activePoi.name}
          </text>
        </g>
      )}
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
}) {
  const [miniCollapsed, setMiniCollapsed] = useState(false);
  const [miniMode, setMiniMode] = useState<MapMode>("near");
  const [fullMode, setFullMode] = useState<MapMode>("all");
  const [drawerOpen, setDrawerOpen] = useState(false);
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
          setPos({ x: ev.x, y: ev.y, heading: ev.heading });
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
      if (r.width > 0 && r.height > 0) setBoxAspect(r.width / r.height);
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

  const posKeyX = Math.round(pos.x);
  const posKeyY = Math.round(pos.y);

  const activeRoute = useMemo(() => {
    if (!inCity || !target) return [];
    return findCityRoute({ x: posKeyX, y: posKeyY }, target.at);
  }, [inCity, target, posKeyX, posKeyY]);

  const previewRoute = useMemo(() => {
    if (!mapOpen) return [];
    return findCityRoute({ x: posKeyX, y: posKeyY }, selected.at);
  }, [mapOpen, selected, posKeyX, posKeyY]);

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
        setZoom(1);
        setPan({ x: WORLD_CONFIG.width / 2, y: WORLD_CONFIG.height / 2 });
      } else {
        setZoom(2.6);
        setPan(focus ?? { x: pos.x, y: pos.y });
      }
    },
    [pos.x, pos.y],
  );

  const changeZoom = (factor: number) => {
    setZoom((z) => {
      const next = clamp(Number((z * factor).toFixed(2)), 1, 6);
      if (next <= 1.05) {
        setFullMode("all");
        setPan({ x: WORLD_CONFIG.width / 2, y: WORLD_CONFIG.height / 2 });
      }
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
    setZoom((z) => Math.max(z, 2.3));
    setPan({ x: poi.at.x, y: poi.at.y });
    setDrawerOpen(false);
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

  const scaleMeters = Math.max(10, Math.round(100 / zoom / 5) * 5);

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
                    center={
                      miniMode === "near"
                        ? pos
                        : {
                            x: WORLD_CONFIG.width / 2,
                            y: WORLD_CONFIG.height / 2,
                          }
                    }
                    zoom={miniMode === "near" ? 2.9 : 1}
                    aspect={226 / 132}
                    pos={pos}
                    target={target}
                    route={activeRoute}
                    level={level}
                    showPoiArt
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
              className={`cm-dialog${fullMode === "all" && zoom <= 1.05 ? " cm-overview" : ""}`}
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
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    const d = dragRef.current;
                    const box = wrapRef.current?.getBoundingClientRect();
                    if (!d || !box || box.width <= 0) return;
                    const dx = e.clientX - d.clientX;
                    const dy = e.clientY - d.clientY;
                    if (Math.hypot(dx, dy) > 4) d.moved = true;
                    if (!d.moved) return;
                    const vb = computeViewBox(d.panX, d.panY, zoom, boxAspect);
                    const scale = box.width / vb.vw;
                    setPan({
                      x:
                        vb.vw >= WORLD_CONFIG.width
                          ? WORLD_CONFIG.width / 2
                          : clamp(
                              d.panX - dx / scale,
                              vb.vw / 2,
                              WORLD_CONFIG.width - vb.vw / 2,
                            ),
                      y:
                        vb.vh >= WORLD_CONFIG.height
                          ? WORLD_CONFIG.height / 2
                          : clamp(
                              d.panY - dy / scale,
                              vb.vh / 2,
                              WORLD_CONFIG.height - vb.vh / 2,
                            ),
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
                    onPickPoi={(p) => {
                      if (!dragRef.current?.moved) setSelectedCode(p.code);
                    }}
                  />
                </div>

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
                                <strong>{p.name}</strong>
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

                {/* Thẻ công trình đang chọn nổi góc dưới trái (biển hiệu + ảnh 3D + nút chỉ đường) */}
                <div className="cm-poi-card">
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
                  </div>
                </div>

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
                    {scaleMeters} m · {zoom.toFixed(1)}×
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
