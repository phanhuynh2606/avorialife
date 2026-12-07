"use client";
import { GiCardboardBox } from "./icons";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CITY_MAP_POIS, NPCS, SPAWN_POINT, WORLD_CONFIG, ZONES,
  distance, findCityNavigationRoute, hasReachedCityNavigationTarget, routeLength,
  type PoiDef, type Point, type ZoneId,
} from "@avoria/game-config";
import { playSfx } from "@avoria/game-client/audio";
import { useSetting } from "../lib/settings";
import type { GameBridge } from "@avoria/game-client/bridge";
import { advanceMapRotation, clamp, computeViewBox, fitWidthZoom, foldVi, matchesMapFilter, matchesMapSearch, scaleBar, MAP_H, MAP_PAD, MAP_W, poiPinColor, POI_IMAGES, type MapFilter, type MapMode } from "./city-map-view";
import { CityMap2D } from "./CityMap2D";
import { GiHouse, GiMagnifyingGlass, GiPadlock, Icon } from "./icons";
import { CityMinimap, Compass } from "./CityMinimap";
import { showCityPinOnce, useCityDiscovery, useCityPin } from "../lib/city-pin";
import { jobPinStatus } from "../lib/city-discovery";
import { useJobPins } from "../hooks/use-job-pins";

export { CityMap2D } from "./CityMap2D";
export { fitWidthZoom, mapIcon, poiCategory, POI_IMAGES, type MapFilter, type MapMode } from "./city-map-view";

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

function useCityRoute(target: PoiDef | null, x: number, y: number, driving: boolean, parking?: Point) {
  const last = useRef<{ target: PoiDef; driving: boolean; parking?: Point; time: number; route: Point[] } | null>(null);
  const [result, setResult] = useState<typeof last.current>(null);
  useEffect(() => {
    if (!target) {
      last.current = null;
      setResult(null);
      return;
    }
    const now = performance.now();
    const pos = { x, y };
    const previous = last.current;
    if (previous?.target === target && previous.driving === driving && previous.parking === parking &&
        now - previous.time < REPATH_INTERVAL_MS &&
        (previous.route.length < 2 || closestRouteSegment(pos, previous.route).distanceSquared <= REPATH_DISTANCE ** 2)) return;
    const route = findCityNavigationRoute(pos, parking ?? target.at, driving, parking ? undefined : target.code);
    const next = { target, driving, parking, time: now, route: route.length ? route : EMPTY_ROUTE };
    last.current = next;
    setResult(next);
  }, [target, x, y, driving, parking]);
  return result?.target === target && result.driving === driving && result.parking === parking ? result.route : EMPTY_ROUTE;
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
  shipperDoorDropoff,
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
  shipperDoorDropoff?: boolean;
}) {
  const [fullMode, setFullMode] = useState<MapMode>("all");
  const pinned = useCityPin();
  const discovery = useCityDiscovery();
  const jobs = useJobPins(level, discovery?.daily);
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
  const [selectedPoi, setSelectedPoi] = useState<PoiDef | null>(null);
  const [pinnedSelection, setPinnedSelection] = useState(false);
  const [routedPoi, setRoutedPoi] = useState<PoiDef | null>(null);
  const [pos, setPos] = useState({
    x: initialPos.x,
    y: initialPos.y,
    heading: 0,
    riding: false,
    rotation: { at: initialPos, degrees: 0 },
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

  useEffect(() => {
    if (!pinned || !showCityPinOnce(pinned)) return;
    setFilter("all");
    setSearch("");
    setSelectedPoi(pinned.poi);
    setPinnedSelection(true);
    setPan(pinned.poi.at);
    setFullMode("near");
    setZoom((value) => Math.max(value, 5.5));
    setCardOpen(true);
    if (window.innerWidth < 900) setDrawerOpen(false);
    onMapOpenChange(true);
  }, [pinned, onMapOpenChange]);

  const wrapRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    clientX: number;
    clientY: number;
    panX: number;
    panY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    setPos((p) => ({
      ...p,
      x: initialPos.x,
      y: initialPos.y,
      rotation: { ...p.rotation, at: { x: initialPos.x, y: initialPos.y } },
    }));
  }, [initialPos.x, initialPos.y]);

  useEffect(
    () =>
      bridge.onEvent((ev) => {
        if (ev.type === "cityMove") {
          const at = { x: ev.x, y: ev.y };
          setPos((previous) => ({
            ...at,
            heading: ev.heading,
            riding: !!ev.riding,
            rotation: advanceMapRotation(previous.rotation, at, ev.heading),
          }));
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

  const target = routedPoi?.code === targetCode
    ? routedPoi
    : (CITY_MAP_POIS.find((p) => p.code === targetCode) ?? null);
  const selected = selectedPoi ?? target ?? CITY_MAP_POIS[0]!;
  const selectedIsTarget = target?.code === selected.code &&
    target.at.x === selected.at.x && target.at.y === selected.at.y;

  useEffect(() => {
    if (routedPoi && routedPoi.code !== targetCode) setRoutedPoi(null);
  }, [routedPoi, targetCode]);

  const gpsSound = useSetting("gpsSound");
  const lastGuidanceCue = useRef<string | undefined>(undefined);
  const parking = pos.riding && shipperDoorDropoff && target?.code === shipperTarget ? target?.shipperDoor?.parking : undefined;
  const activeRoute = useCityRoute(inCity ? target : null, pos.x, pos.y, pos.riding, parking);
  const previewTarget = mapOpen && !selectedIsTarget && !pinnedSelection ? selected : null;
  const previewRoute = useCityRoute(previewTarget, pos.x, pos.y, pos.riding);
  const selectedRoute = selectedIsTarget ? activeRoute : previewRoute;

  useEffect(() => {
    if (!inCity || !target || parking) return;
    if (hasReachedCityNavigationTarget(pos, target, pos.riding, activeRoute)) {
      setTargetCode(null);
      const cue = `delivery:${target.code}`;
      if (gpsSound && (target.code !== shipperTarget || lastGuidanceCue.current !== cue)) playSfx("bell");
      if (target.code === shipperTarget) lastGuidanceCue.current = cue;
      onNotice?.(`Đã tới ${target.name}`);
    }
  }, [inCity, target, pos, activeRoute, gpsSound, shipperTarget, onNotice, setTargetCode, parking]);

  const nextSegment = closestRouteSegment(pos, activeRoute).next;
  useEffect(() => {
    if (!inCity || (!target && !shipperTarget)) {
      lastGuidanceCue.current = undefined;
      return;
    }
    const delivery = shipperTarget ? CITY_MAP_POIS.find((poi) => poi.code === shipperTarget) : undefined;
    const turn = activeRoute[nextSegment];
    const before = activeRoute[nextSegment - 1];
    const after = activeRoute[nextSegment + 1];
    let cue: string | undefined;
    if (delivery && hasReachedCityNavigationTarget(pos, delivery, pos.riding, [])) {
      cue = `delivery:${delivery.code}`;
    } else if (target && before && turn && after && distance(pos, turn) <= 18) {
      const a = Math.atan2(turn.y - before.y, turn.x - before.x);
      const b = Math.atan2(after.y - turn.y, after.x - turn.x);
      if (Math.cos(b - a) < Math.SQRT1_2) cue = `${target.code}:${turn.x},${turn.y}`;
    }
    if (!cue || cue === lastGuidanceCue.current) return;
    lastGuidanceCue.current = cue;
    if (gpsSound) playSfx("bell");
  }, [inCity, target, shipperTarget, pos, activeRoute, nextSegment, gpsSound]);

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
    selectedRoute.length >= 2
      ? Math.round(routeLength(selectedRoute))
      : Math.round(distance(pos, selected.at));

  const nextWaypoint = activeRoute[nextSegment] ?? target?.at ?? pos;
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

  const pickPoi = (poi: PoiDef) => {
    if (dragRef.current?.moved) return;
    setPinnedSelection(false);
    setSelectedPoi(poi);
    setCardOpen(true);
  };

  const zoneId: ZoneId = pos.x >= 300 ? "z2_ben_sen" : "z1_xom_cho";

  const filteredPois = useMemo(() => {
    if (!mapOpen) return [];
    const q = foldVi(search.trim());
    return CITY_MAP_POIS.filter((p) => {
      if (!matchesMapFilter(p.code, filter)) return false;
      if (!q) return true;
      const npcName = p.npc ? npcByCode.get(p.npc) : undefined;
      const jobName = jobs.find((job) => job.poi.code === p.code)?.name;
      return matchesMapSearch(p, q, npcName, jobName);
    }).sort((a, b) => distance(pos, a.at) - distance(pos, b.at));
  }, [mapOpen, filter, search, npcByCode, pos, jobs]);

  const startRoute = (poi: PoiDef) => {
    setSelectedPoi(poi);
    if (!inCity) {
      onNotice?.("Bước qua cổng sắt ngoài ngõ để ra Phố và bật dẫn đường");
      return;
    }
    setRoutedPoi(poi);
    setTargetCode(poi.code);
    onMapOpenChange(false);
  };

  const focusPoi = (poi: PoiDef) => {
    setPinnedSelection(false);
    setSelectedPoi(poi);
    setFullMode("near");
    setZoom((z) => Math.max(z, 5.5));
    setPan({ x: poi.at.x, y: poi.at.y });
    setCardOpen(true);
    if (window.innerWidth < 900) setDrawerOpen(false);
  };

  const nearbyPoi = useMemo(() => {
    let best: PoiDef | null = null;
    let bestD = 32;
    for (const p of CITY_MAP_POIS) {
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
          <CityMinimap
            subtitle={nearbyPoi?.name ?? ZONES[zoneId].name}
            pos={pos}
            rotation={pos.rotation.degrees}
            target={target}
            route={activeRoute}
            level={level}
            marks={marks}
            onOpenMap={() => onMapOpenChange(true)}
            onPickPoi={(poi) => {
              focusPoi(poi);
              onMapOpenChange(true);
            }}
          />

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
                      ["jobs", "Việc làm"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={filter === id ? "active" : ""}
                      aria-pressed={filter === id}
                      onClick={() => {
                        setFilter(id);
                        setCardOpen(false);
                        if (window.innerWidth >= 900) setDrawerOpen(true);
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
                    filter={filter}
                    cluster={fullMode === "all"}
                    onZoomTo={(at) => {
                      setFullMode("near");
                      setZoom((z) => Math.max(z * 2.2, 4));
                      setPan(at);
                    }}
                    onPickPoi={pickPoi}
                  />
                </div>
                <ul className="cm-legend" aria-label="Chú thích màu địa điểm">
                  {LEGEND.map(([color, label]) => (
                    <li key={label}><i style={{ background: color }} />{label}</li>
                  ))}
                  {boxWidth > 0 && (() => {
                    // Một đơn vị thế giới tương ứng một mét trên thước.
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
                                {jobs.filter((job) => job.poi.code === p.code).map((job) => (
                                  <small key={job.job}>{job.name} · {jobPinStatus(job)}</small>
                                ))}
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
                    {selectedIsTarget ? (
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
                  <span className="cm-ctrl-north"><Compass /></span>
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
