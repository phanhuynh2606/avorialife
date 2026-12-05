"use client";
import { GiCardboardBox } from "./icons";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  NPCS, POIS, SPAWN_POINT, WORLD_CONFIG, ZONES,
  distance, findCityRoute, routeLength,
  type PoiDef, type Point, type ZoneId,
} from "@avoria/game-config";
import type { GameBridge } from "@avoria/game-client/bridge";
import { clamp, computeViewBox, foldVi, scaleBar, MAP_H, MAP_PAD, MAP_W, poiCategory, poiPinColor, POI_IMAGES, type MapFilter } from "./city-map-view";
import { CityMap2D } from "./CityMap2D";
import { useSetting } from "../lib/settings";
import { GiHouse, GiMagnifyingGlass, GiPadlock, Icon } from "./icons";

export { CityMap2D } from "./CityMap2D";
export { mapIcon, poiCategory, POI_IMAGES, type MapFilter } from "./city-map-view";
export type MapMode = "all" | "near";

// Khớp màu trong poiPinColor
const LEGEND = [
  ["#f2a93b", "Mua bán"],
  ["#46b6c9", "Nghỉ chân"],
  ["#a882eb", "Dịch vụ"],
  ["#58c44a", "Cổng về vườn"],
] as const;

const SCALE_BAR_MAX_PX = 90;

/** Khoảng cách theo km cho khớp đồng hồ xe (km/h). */
export const formatKm = (meters: number) =>
  `${(meters / 1000).toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: meters < 10_000 ? 2 : 1 })} km`;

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

const MINI_ASPECT = 226 / 132;
const MINI_COLLAPSED_KEY = "avoria.city.minimap.collapsed";
const MINI_COMPACT_QUERY = "(width < 900px), (height < 700px)";
/** Bản đồ thế giới dọc, khung ngang: zoom để "Toàn khu" lấp đủ bề ngang (rồi bám theo tâm) thay vì để trống 2 bên. */
export const fitWidthZoom = (aspect: number) => Math.max(MAP_W, MAP_H * aspect) / MAP_W;
const MINI_FIT_ZOOM = fitWidthZoom(MINI_ASPECT);
// Ghim/mũi tên tính theo cỡ bản đồ lớn; khung nhỏ chỉ ~230px nên phóng lên cho khỏi còn 1px
const MINI_PIN_SCALE = 3;
const EMPTY_ROUTE: Point[] = [];
const REPATH_DISTANCE = 12;
const REPATH_INTERVAL_MS = 2000;

function closestRouteSegment(pos: Point, route: readonly Point[]) {
  let distanceSquared = Infinity;
  let next = 1;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]!;
    const b = route[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = clamp(((pos.x - a.x) * dx + (pos.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    const squared = (pos.x - a.x - t * dx) ** 2 + (pos.y - a.y - t * dy) ** 2;
    if (squared <= distanceSquared) {
      distanceSquared = squared;
      next = i;
    }
  }
  return { distanceSquared, next };
}

function useCityRoute(target: PoiDef | null, x: number, y: number, driving: boolean) {
  const [route, setRoute] = useState(EMPTY_ROUTE);
  const last = useRef<{ target: PoiDef; driving: boolean; time: number; route: Point[] } | null>(null);
  useEffect(() => {
    if (!target) {
      last.current = null;
      setRoute(EMPTY_ROUTE);
      return;
    }
    const now = performance.now();
    const pos = { x, y };
    const previous = last.current;
    if (previous?.target === target && previous.driving === driving &&
        now - previous.time < REPATH_INTERVAL_MS &&
        (previous.route.length < 2 || closestRouteSegment(pos, previous.route).distanceSquared <= REPATH_DISTANCE ** 2)) return;
    const route = findCityRoute(pos, target.at, driving);
    last.current = { target, driving, time: now, route };
    setRoute(route.length ? route : EMPTY_ROUTE);
  }, [target, x, y, driving]);
  return target ? route : EMPTY_ROUTE;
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
  shipperTarget,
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
  shipperTarget?: string | null;
}) {
  const [miniPreference, setMiniPreference] = useState<boolean | null>(null);
  const [miniCompact, setMiniCompact] = useState(true);
  const miniCollapsed = miniPreference ?? miniCompact;

  useEffect(() => {
    const compact = window.matchMedia(MINI_COMPACT_QUERY);
    const sync = () => setMiniCompact(compact.matches);
    sync();
    compact.addEventListener("change", sync);
    try {
      const saved = localStorage.getItem(MINI_COLLAPSED_KEY);
      if (saved === "true" || saved === "false") setMiniPreference(saved === "true");
    } catch {
      // Vẫn dùng được minimap khi trình duyệt chặn lưu tùy chọn.
    }
    return () => compact.removeEventListener("change", sync);
  }, []);

  const toggleMinimap = () => {
    const collapsed = !miniCollapsed;
    setMiniPreference(collapsed);
    try {
      localStorage.setItem(MINI_COLLAPSED_KEY, String(collapsed));
    } catch {
      // Giữ lựa chọn trong phiên hiện tại.
    }
  };
  const [miniMode, setMiniMode] = useState<MapMode>("near");
  const [fullMode, setFullMode] = useState<MapMode>("all");
  const [drawerOpen, setDrawerOpen] = useState(() => typeof window !== "undefined" && window.innerWidth >= 900);
  // thẻ công trình chỉ hiện sau khi người chơi chọn 1 địa điểm (không che bản đồ lúc mới mở)
  const [cardOpen, setCardOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [boxWidth, setBoxWidth] = useState(0);
  const [pan, setPan] = useState({
    x: WORLD_CONFIG.origin.x + WORLD_CONFIG.width / 2,
    y: WORLD_CONFIG.origin.y + WORLD_CONFIG.height / 2,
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
      setBoxWidth(r.width);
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

  const activeRoute = useCityRoute(inCity ? target : null, pos.x, pos.y, pos.riding);
  const previewTarget = mapOpen && selected !== target ? selected : null;
  const alternateRoute = useCityRoute(previewTarget, pos.x, pos.y, pos.riding);
  const previewRoute = selected === target ? activeRoute : alternateRoute;

  useEffect(() => {
    bridge.send({
      type: "setNavRoute",
      points: activeRoute,
      targetCode: target?.code ?? null,
      shipperCode: inCity ? (shipperTarget ?? null) : null,
    });
  }, [bridge, activeRoute, target?.code, inCity, shipperTarget]);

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

  const mapRotate = useSetting("mapRotate");
  // Bản đồ lớn chỉ xoay khi xem quanh mình; xem toàn khu giữ Bắc ở trên cho dễ định hướng
  const bigRotate = mapRotate && fullMode === "near";
  const headingDeg = (-pos.heading * 180) / Math.PI;
  const nextWaypoint = activeRoute[closestRouteSegment(pos, activeRoute).next] ?? target?.at ?? pos;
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
        setPan({ x: WORLD_CONFIG.origin.x + WORLD_CONFIG.width / 2, y: pos.y });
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
    if (!mapOpen) return [];
    const q = foldVi(search.trim());
    return POIS.filter((p) => {
      if (filter !== "all" && poiCategory(p.code) !== filter) return false;
      if (!q) return true;
      const npcName = p.npc ? (npcByCode.get(p.npc) ?? "") : "";
      return (
        foldVi(p.name).includes(q) ||
        foldVi(npcName).includes(q) ||
        foldVi(ZONES[p.zoneId].name).includes(q)
      );
    }).sort((a, b) => distance(pos, a.at) - distance(pos, b.at));
  }, [mapOpen, filter, search, npcByCode, pos]);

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
                onClick={toggleMinimap}
                aria-expanded={!miniCollapsed}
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
                    headingUp={mapRotate && miniMode === "near"}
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
                  <span>{mapRotate && miniMode === "near" ? "Hướng đi ở trên" : "Bắc ở trên"}</span>
                  <Compass deg={mapRotate && miniMode === "near" ? -headingDeg : 0} />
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
                  Còn {formatKm(routeDist)} · {formatWalkBikeEta(routeDist, level)}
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
                    let dx = e.clientX - d.clientX;
                    let dy = e.clientY - d.clientY;
                    // chỉ giữ con trỏ khi đã kéo thật: giữ từ lúc nhấn thì click rơi vào khung, ghim không nhận
                    if (!d.moved && Math.hypot(dx, dy) > 4) {
                      d.moved = true;
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }
                    if (!d.moved) return;
                    const vb = computeViewBox(d.panX, d.panY, zoom, boxAspect);
                    const scale = box.width / vb.vw;
                    // bản đồ đang xoay: đổi hướng kéo trên màn hình sang hướng thế giới
                    if (bigRotate) {
                      const r = (headingDeg * Math.PI) / 180;
                      [dx, dy] = [dx * Math.cos(r) - dy * Math.sin(r), dx * Math.sin(r) + dy * Math.cos(r)];
                    }
                    setPan({
                      // kéo được tới cả phần lề quanh bản đồ (MAP_PAD) để thấy ghim sát mép
                      x:
                        vb.vw >= MAP_W
                          ? WORLD_CONFIG.origin.x + WORLD_CONFIG.width / 2
                          : clamp(d.panX - dx / scale, WORLD_CONFIG.origin.x + vb.vw / 2 - MAP_PAD, WORLD_CONFIG.origin.x + WORLD_CONFIG.width + MAP_PAD - vb.vw / 2),
                      y:
                        vb.vh >= MAP_H
                          ? WORLD_CONFIG.origin.y + WORLD_CONFIG.height / 2
                          : clamp(d.panY - dy / scale, WORLD_CONFIG.origin.y + vb.vh / 2 - MAP_PAD, WORLD_CONFIG.origin.y + WORLD_CONFIG.height + MAP_PAD - vb.vh / 2),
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
                    headingUp={bigRotate}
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
                  {boxWidth > 0 && (() => {
                    // 1 đơn vị thế giới = 1 m; xoay bản đồ không đổi tỉ lệ nên thước vẫn đúng
                    const bar = scaleBar(computeViewBox(pan.x, pan.y, zoom, boxAspect).vw / boxWidth, SCALE_BAR_MAX_PX);
                    return (
                      <li className="cm-scalebar" aria-label={`Tỉ lệ ${formatKm(bar.meters)}`}>
                        <b style={{ width: bar.px }} />
                        {formatKm(bar.meters)}
                      </li>
                    );
                  })()}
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
                                <strong>{p.code === shipperTarget && <GiCardboardBox aria-label="Điểm Shipper" />}{marks[p.code] && <b className="cm-mark">{marks[p.code]}</b>}{p.name}</strong>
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
                                {routingHere ? "Đang dẫn" : formatKm(d)}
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
                      Theo đường phố {formatKm(selectedDist)} (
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
                  <span className="cm-ctrl-north"><Compass deg={bigRotate ? -headingDeg : 0} /></span>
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

/** La bàn nhỏ: kim chỉ Bắc xoay theo bản đồ. */
function Compass({ deg }: { deg: number }) {
  return <span className="cm-compass" title="Hướng Bắc"><i style={{ transform: `rotate(${deg}deg)` }}>↑</i> Bắc</span>;
}
