"use client";

import { memo, useEffect, useMemo, useState, type SVGProps } from "react";
import { HanoiStreetLabels } from "./HanoiStreetLabels";
import {
  HANOI_MAP, HANOI_OFFSET, HANOI_PORTALS, HANOI_SHOPS, THE_HUC,
  TURTLE_TOWER, NGOC_SON, SERVICE_BUILDING_OBSTACLES,
  isPedestrianPath, roadWidth, CITY_MAP_POIS, POIS, WORLD_CONFIG,
  type PoiDef, type Point, type Rect,
} from "@avoria/game-config";
import { clamp, computeDestinationPin, computeViewBox, mapIcon, matchesMapFilter, poiPinColor, POI_IMAGES, type MapFilter } from "./city-map-view";
import { useJobPins } from "../hooks/use-job-pins";
import { useCityDiscovery } from "../lib/city-pin";
import { useJobState } from "../lib/job-state";
import { isJobPinAvailable, jobPinStatus } from "../lib/city-discovery";
import styles from "./city-map-hud.module.css";

const polyPoints = (pts: readonly Point[]) =>
  pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
// Share one raster between the minimap, phone and main map. SVG still owns the pins and viewBox.
const TERRAIN_PIXELS_PER_METER = 3;
let terrainImage: Promise<string | undefined> | undefined;

async function bakeTerrain() {
  // Let the loading screen paint before rasterizing the shared map.
  await new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
  const { origin, width, height } = WORLD_CONFIG;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * TERRAIN_PIXELS_PER_METER);
  canvas.height = Math.ceil(height * TERRAIN_PIXELS_PER_METER);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return undefined;
  ctx.fillStyle = "#e4e2c6";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(canvas.width / width, canvas.height / height);
  ctx.translate(HANOI_OFFSET.x - origin.x, HANOI_OFFSET.y - origin.y);
  const trace = (points: readonly Point[]) => {
    const first = points[0];
    if (!first) return;
    ctx.moveTo(first.x, first.y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i]!.x, points[i]!.y);
  };
  const polygons = (items: typeof HANOI_MAP.water, color: string) => {
    ctx.fillStyle = color;
    for (const { outline, holes } of items) {
      ctx.beginPath();
      trace(outline);
      ctx.closePath();
      for (const hole of holes ?? []) {
        trace(hole);
        ctx.closePath();
      }
      ctx.fill("evenodd");
    }
  };
  polygons(HANOI_MAP.greenery, "#a8c486");
  polygons(HANOI_MAP.water, "#79b3c4");
  ctx.lineJoin = "round";
  for (const road of HANOI_MAP.roads) {
    ctx.beginPath();
    trace(road.line);
    ctx.strokeStyle = isPedestrianPath(road.kind) ? "#efe3c4" : "#fffaf0";
    ctx.lineWidth = roadWidth(road.kind);
    ctx.stroke();
  }
  polygons(HANOI_MAP.buildings.filter((p) => !p.hidden3d), "#cfa682");
  ctx.beginPath();
  trace([THE_HUC.shore, THE_HUC.island]);
  ctx.strokeStyle = "#b83d2c";
  ctx.lineWidth = 6.8;
  ctx.stroke();
  return new Promise<string | undefined>((resolve) => {
    canvas.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : undefined));
  });
}

const MapTerrain = memo(function MapTerrain() {
  const [image, setImage] = useState<string>();
  useEffect(() => {
    let active = true;
    (terrainImage ??= bakeTerrain()).then((url) => { if (active) setImage(url); });
    return () => { active = false; };
  }, []);
  return image ? <image href={image} x={WORLD_CONFIG.origin.x} y={WORLD_CONFIG.origin.y}
    width={WORLD_CONFIG.width} height={WORLD_CONFIG.height}
    preserveAspectRatio="none" pointerEvents="none" data-map-terrain /> : null;
});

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
  const bg = mark === "✔" || mark === "?" ? "#3fae4f" : mark === "★" ? "#f2b632" : "#a23d20";
  return (
    <g pointerEvents="none">
      {mark === "❗" ? (
        <IconPin at={at} r={4.6 * s} ring={bg} href={mapIcon("quest")} />
      ) : (
        <>
          <circle cx={at.x} cy={at.y} r={4.6 * s} fill={bg} stroke="#fff" strokeWidth={1 * s} />
          <text x={at.x} y={at.y + 2.2 * s} textAnchor="middle" fontSize={6 * s} fontWeight="900" fill="#fff">
            {mark}
          </text>
        </>
      )}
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

// trùng tên biển hiệu 3D (HanoiSigns) nhưng viết thường cho bản đồ
const LANDMARK_LABELS: Record<string, string> = {
  nha_tho_lon: "Nhà Thờ Lớn",
  mua_roi: "Nhà Hát Múa Rối",
  buu_dien: "Bưu Điện Hà Nội",
};
const NO_STOPS: readonly PoiDef[] = [];
const NO_LEGS: readonly (readonly Point[])[] = [];

// Mũi tên trong ảnh nghiêng 45° sang phải so với hướng lên của bản đồ.
const PLAYER_ICON_ANGLE_OFFSET = 45;
const FARM_GATE_CODE = "cong_xom_vuon";
const farmGate = POIS.find((poi) => poi.code === FARM_GATE_CODE);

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
  pois = CITY_MAP_POIS,
  extraCourts = [],
  onPickPoi,
  onPickPoint,
  marks: suppliedMarks,
  filter = "all",
  cluster = false,
  onZoomTo,
  rotation,
  edgeDistance,
  stops = NO_STOPS,
  nextLegs = NO_LEGS,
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
  onPickPoint?: (point: Point) => void;
  marks?: Record<string, string>;
  filter?: MapFilter;
  /** Gộp ghim gần nhau thành vòng có số (bản đồ lớn lúc xem toàn khu) */
  cluster?: boolean;
  onZoomTo?: (at: Point) => void;
  /** Góc xoay liên tục của minimap, tính bằng độ. */
  rotation?: number;
  edgeDistance?: string;
  /** Lộ trình nhiều chặng theo thứ tự; chặng đầu là `target`, vẽ số thứ tự trên từng ghim. */
  stops?: readonly PoiDef[];
  /** Tuyến nét đứt của các chặng sau chặng đầu. */
  nextLegs?: readonly (readonly Point[])[];
}) {
  const discovery = useCityDiscovery();
  const marks = suppliedMarks ?? discovery?.marks ?? {};
  const jobs = useJobPins(level, discovery?.daily);
  const stopIndex = new Map(stops.map((stop, index) => [stop.code, index]));
  const session = useJobState()?.session;
  const cleanupHints = useMemo(() => {
    if (session?.job !== "cleanup" || !session.cleanupMapHints) return [];
    return session.points.filter((_, i) => !session.done[i])
      .sort((a, b) => Math.hypot(a.x - pos.x, a.y - pos.y) - Math.hypot(b.x - pos.x, b.y - pos.y))
      .slice(0, session.cleanupMapHints);
  }, [session, pos.x, pos.y]);
  // Ca Phát báo: chỉ ghim điểm giao kế tiếp (done là đoạn đầu đã giao)
  const paperHint = session?.job === "paper" ? session.points[session.done.indexOf(false)] : undefined;
  const jobsByPoi = useMemo(() => new Map(jobs.map((job) => [job.poi.code, job])), [jobs]);
  const vb = computeViewBox(center.x, center.y, zoom, aspect);
  const headingDeg = (-pos.heading * 180) / Math.PI;
  const chosen = selected ?? target;
  const activePoi = chosen && matchesMapFilter(chosen.code, filter) ? chosen : null;
  const previewIsTarget = selected && target && selected.code === target.code &&
    selected.at.x === target.at.x && selected.at.y === target.at.y;
  const s = (vb.vw / WORLD_CONFIG.width) * pinScale;
  const badge = Math.min(s, vb.vw / 48, vb.vh / 32);
  const pin = target && edgeDistance !== undefined
    ? computeDestinationPin(vb, pos, target.at, rotation ?? 0, { x: 23 * badge, y: 15 * badge })
    : null;
  const activeArrows = useMemo(
    () => (route.length >= 2 ? routeArrows(route, Math.max(10, 22 * s)) : []),
    [route, s],
  );
  const { shownShops, clusters, pinPois, spot, labelY } = useMemo(() => {
    const shownPois = pois.filter(
      (p) => matchesMapFilter(p.code, filter) && (
        zoom >= 4 ||
        (!HANOI_SHOPS.some((sh) => sh.code === p.code) &&
          p.code !== FARM_GATE_CODE &&
          !p.code.endsWith(":tiem_hat_giong") &&
          !p.code.endsWith(":tram_thu_mua"))),
    );
    const shownShops = zoom >= 4 ? HANOI_SHOPS.filter((shop) => matchesMapFilter(shop.code, filter)) : [];
    // Gộp tham lam: ghim cách tâm cụm < 30 đơn vị ghim thì vào cụm; cụm ≥ 2 vẽ thành vòng có số, bấm để phóng tới
    const groups: { at: Point; members: PoiDef[] }[] = [];
    if (cluster)
      for (const p of shownPois.filter((poi) => !jobsByPoi.has(poi.code))) {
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
    return { shownShops, clusters, pinPois, spot, labelY };
  }, [pois, zoom, cluster, s, showPoiArt, jobsByPoi, filter]);

  function pinActions(poi: PoiDef): SVGProps<SVGGElement> {
    if (!onPickPoi) return {};
    const job = jobsByPoi.get(poi.code);
    const mark = marks[poi.code];
    const sideStatus = mark === "!" ? " · NPC có việc nhờ" : mark === "?" ? " · Việc xong, báo NPC" : "";
    const jobStatus = job ? ` · ${job.name} · ${jobPinStatus(job)}` : "";
    const inTrip = stopIndex.get(poi.code);
    const tripStatus = inTrip === undefined ? "" : ` · Chặng ${inTrip + 1} của lộ trình`;
    return {
      role: "button",
      "aria-label": `${poi.name}${jobStatus}${sideStatus}${tripStatus}`,
      tabIndex: interactive ? 0 : undefined,
      style: { cursor: "pointer" },
      onPointerDown: interactive ? undefined : (event) => {
        // Giữ đúng ghim đã chạm nếu bản đồ dịch chuyển trước khi nhả tay.
        if (event.button === 0) event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerUp: interactive ? undefined : (event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) onPickPoi(poi);
      },
      onClick: (event) => {
        event.stopPropagation();
        // Trên màn hình cảm ứng, click tổng hợp có thể rơi vào ghim đã xoay vào chỗ ngón tay.
        if (interactive || event.detail === 0) onPickPoi(poi);
      },
      onKeyDown: (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onPickPoi(poi);
        }
      },
    };
  }

  return (
    <svg
      viewBox={`${vb.x} ${vb.y} ${vb.vw} ${vb.vh}`}
      preserveAspectRatio="xMidYMid slice"
      className="cm-svg"
      aria-label="Bản đồ Hà Nội 2D"
      onClick={onPickPoint && ((event) => {
        const matrix = event.currentTarget.getScreenCTM();
        if (!matrix) return;
        const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
        onPickPoint({ x: point.x, y: point.y });
      })}
    >
      <g
        key={rotation === undefined ? "north-up" : "heading-up"}
        className={rotation === undefined ? undefined : styles.rotating}
        style={rotation === undefined ? undefined : {
          transform: `rotate(${rotation}deg)`,
          transformOrigin: `${vb.x + vb.vw / 2}px ${vb.y + vb.vh / 2}px`,
        }}
      >
      <rect
        x={WORLD_CONFIG.origin.x}
        y={WORLD_CONFIG.origin.y}
        width={WORLD_CONFIG.width}
        height={WORLD_CONFIG.height}
        fill="#e4e2c6"
      />
      <MapTerrain />
      <g transform={`translate(${HANOI_OFFSET.x} ${HANOI_OFFSET.y})`}>
        {streetScale > 0 && (
          <HanoiStreetLabels
            roads={HANOI_MAP.roads}
            left={vb.x - HANOI_OFFSET.x}
            right={vb.x + vb.vw - HANOI_OFFSET.x}
            top={vb.y - HANOI_OFFSET.y}
            bottom={vb.y + vb.vh - HANOI_OFFSET.y}
            font={7 * vb.vw * streetScale / WORLD_CONFIG.width}
          />
        )}
        {/* chân nhà công trình img2threejs (ẩn khỏi lớp nhà OSM) + công trình lớn có tên */}
        {SERVICE_BUILDING_OBSTACLES.map((b) => (
          <path key={b.id} d={`M ${polyPoints(b.outline)} Z`} fill="#c98f5c" stroke="#7d5b2d" strokeWidth={0.4} />
        ))}
        {(HANOI_MAP.landmarks ?? []).map((l) => (
          <g key={l.id} transform={`translate(${l.x} ${l.y})`}>
            <rect x={-l.w / 2} y={-l.d / 2} width={l.w} height={l.d} transform={`rotate(${l.angle})`}
              fill="#b9794f" stroke="#6b4325" strokeWidth={0.6} />
            {LANDMARK_LABELS[l.id] && (
              <g pointerEvents="none">
                <IconPin at={{ x: 0, y: -10 * s }} r={5 * s} ring={poiPinColor(l.id)} href={mapIcon(l.id)} />
                <text y={2 * s} fontSize={6.5 * s} fontWeight="800" fill="#3b2410" stroke="#f5ecd2"
                  strokeWidth={1.6 * s} paintOrder="stroke" textAnchor="middle">
                  {LANDMARK_LABELS[l.id]}
                </text>
              </g>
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
        <g key={p.id} {...(farmGate ? pinActions({ ...farmGate, at: p.at }) : {})}>
          <Leader from={p.at} to={spot.get(p.id)!} w={0.6 * s} />
          <IconPin at={spot.get(p.id)!} r={5 * s} ring="#58c44a" href={mapIcon("cong_xom_vuon")} />
        </g>
      ))}
      {shownShops.map((p) => {
        const at = spot.get(`${p.gate}:${p.code}`)!;
        const poi = POIS.find((v) => v.code === p.code);
        return (
          <g
            key={`${p.gate}:${p.code}`}
            {...(poi ? pinActions({ ...poi, at: p.at }) : {})}
          >
            <title>{poi?.name ?? p.code}</title>
            <Leader from={p.at} to={at} w={0.6 * s} />
            <IconPin at={at} r={4.2 * s} ring="#f2a93b" href={mapIcon(p.code)} />
            {interactive && zoom >= 6 && (
              <text x={at.x} y={at.y + 8 * s} textAnchor="middle" fontSize={5 * s} fontWeight="700" fill="#241608"
                stroke="#f5ecd2" strokeWidth={1.5 * s} paintOrder="stroke" pointerEvents="none">
                {poi?.name ?? p.code}
              </text>
            )}
          </g>
        );
      })}
      {previewRoute && previewRoute.length >= 2 && !previewIsTarget && (
          <polyline
            points={polyPoints(previewRoute)}
            fill="none"
            stroke="#ffd86b"
            strokeWidth={2.8 * s}
            strokeDasharray={`${4.5 * s} ${3 * s}`}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.92}
            pointerEvents="none"
          />
        )}

      {/* Các chặng sau của lộ trình nhiều chặng: nét đứt, mảnh hơn tuyến đang dẫn */}
      {nextLegs.map((leg, index) => leg.length >= 2 && (
        <polyline
          key={index}
          points={polyPoints(leg)}
          fill="none"
          stroke="#2f9a4a"
          strokeWidth={2.8 * s}
          strokeDasharray={`${4.5 * s} ${3 * s}`}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={0.8}
          pointerEvents="none"
        />
      ))}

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
        const job = jobsByPoi.get(p.code);
        const mark = marks[p.code];
        const badgeY = at.y - (showPoiArt ? 20 : 9) * s;
        const locked = p.minLevel > level;
        const isSel = activePoi?.code === p.code;
        const fill = locked ? "#7b7467" : poiPinColor(p.code);
        const imgUrl = POI_IMAGES[p.code];
        // ảnh công trình chỉ vẽ ở bản đồ lớn; còn lại (minimap, cây xăng) dùng huy hiệu icon
        const useIcon = !(showPoiArt && imgUrl);
        const artSize = (isSel ? 26 : 19) * s;
        return (
          <g key={p.code} {...pinActions(p)}>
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
            {job ? (
              <text x={at.x} y={at.y + 12 * s} textAnchor="middle" fill="#fff2cf" stroke="#47311d"
                strokeWidth={4 * s} strokeLinejoin="round" paintOrder="stroke" fontSize={7.8 * s} fontWeight="800" pointerEvents="none">
                {job.name}
                <tspan x={at.x} dy={9 * s} fontSize={7 * s}>
                  {job.locked ? `Lv ${job.unlockLevel} · ` : ""}{job.remaining === null ? "Chờ số ca" : `Còn ${job.remaining} ca`}
                </tspan>
              </text>
            ) : (showLabels ?? (interactive && zoom >= 1.5)) && !isSel && labelY.has(p.code) && (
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
            {mark && <MarkBadge at={{ x: at.x + 6 * s, y: badgeY }} s={s} mark={mark} />}
            {mark !== "!" && isJobPinAvailable(job) && (
              <MarkBadge at={{ x: at.x + 10 * s, y: at.y - 4 * s }} s={s} mark="!" />
            )}
          </g>
        );
      })}

      {target && !pin?.edge && (
        <image
          href={mapIcon("destination")}
          x={target.at.x - 8 * s}
          y={target.at.y - 8 * s}
          width={16 * s}
          height={16 * s}
          pointerEvents="none"
        />
      )}

      {/* Số thứ tự ghim của lộ trình nhiều chặng; chặng đầu lệch góc để không che cờ đích */}
      {stops.map((stop, index) => {
        const at = index === 0
          ? { x: stop.at.x + 7.5 * s, y: stop.at.y - 7.5 * s }
          : { x: stop.at.x, y: stop.at.y };
        return (
          <g key={stop.code} pointerEvents="none">
            <circle cx={at.x} cy={at.y} r={5.6 * s} fill="#2456c4" stroke="#fff7cc" strokeWidth={1.2 * s} />
            <text x={at.x} y={at.y + 2.6 * s} textAnchor="middle" fontSize={7.2 * s} fontWeight="900" fill="#fff">
              {index + 1}
            </text>
          </g>
        );
      })}

      {/* Vị trí & hướng nhìn người chơi */}
      {cleanupHints.map((point) => (
        <circle key={`${point.x}:${point.y}`} cx={point.x} cy={point.y} r={4.8 * s}
          fill="#ffe666" stroke="#442d19" strokeWidth={1.5 * s} pointerEvents="none">
          <title>Túi rác gần bạn</title>
        </circle>
      ))}
      {paperHint && (
        <circle cx={paperHint.x} cy={paperHint.y} r={4.8 * s}
          fill="#ffe666" stroke="#442d19" strokeWidth={1.5 * s} pointerEvents="none">
          <title>Điểm giao báo kế tiếp</title>
        </circle>
      )}
      <g transform={`translate(${pos.x} ${pos.y})`} pointerEvents="none">
        <image
          href={mapIcon("player")}
          x={-10 * s}
          y={-10 * s}
          width={20 * s}
          height={20 * s}
          className={rotation === undefined ? undefined : styles.rotating}
          style={{ transform: `rotate(${(rotation === undefined ? headingDeg : -rotation) - PLAYER_ICON_ANGLE_OFFSET}deg)` }}
        />
      </g>

      {/* Biển tên POI đang chọn */}
      {interactive && activePoi && (
        <g
          className="cm-selected-poi-label"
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
      </g>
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
      {target && pin?.edge && (
        <g transform={`translate(${pin.at.x} ${pin.at.y})`} pointerEvents="none">
          <title>{target.name} · {edgeDistance}</title>
          <rect x={-22 * badge} y={-8 * badge} width={44 * badge} height={16 * badge}
            rx={6 * badge} fill="#1e293b" stroke="#f2c454" strokeWidth={0.7 * badge} />
          <image href={mapIcon("destination")} x={-21 * badge} y={-7 * badge} width={14 * badge} height={14 * badge} />
          <text x={7 * badge} y={2.5 * badge} textAnchor="middle" fill="#fff4dc" fontSize={7 * badge} fontWeight="800">
            {edgeDistance}
          </text>
        </g>
      )}
    </svg>
  );
}
