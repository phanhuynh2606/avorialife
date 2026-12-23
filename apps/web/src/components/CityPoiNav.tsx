"use client";
import { GiCardboardBox } from "./icons";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CITY_MAP_POIS, CITY_NAVIGATION_POIS, NPCS, SPAWN_POINT, WORLD_CONFIG, ZONES,
  distance, findCityNavigationRoute, formatDistance, hasReachedCityNavigationTarget, poiGuideCard, zoneAt,
  type PoiDef, type Point, type ZoneId,
} from "@avoria/game-config";
import { playSfx } from "@avoria/game-client/audio";
import { formatWalkBikeEta, upcomingTurn } from "../lib/city-navigation";
import { useSetting } from "../lib/settings";
import type { GameBridge } from "@avoria/game-client/bridge";
import { advanceMapRotation, clamp, computeViewBox, fitWidthZoom, foldVi, matchesMapFilter, matchesMapSearch, scaleBar, MAP_H, MAP_PAD, MAP_W, poiPinColor, POI_IMAGES, type MapFilter, type MapMode } from "./city-map-view";
import { CityMap2D } from "./CityMap2D";
import { CityPoiCard } from "./CityPoiCard";
import { CityTripStrip } from "./CityTripStrip";
import { GiHouse, GiMagnifyingGlass, GiPadlock, Icon } from "./icons";
import { CityMinimap } from "./CityMinimap";
import { CityMapControls } from "./CityMapControls";
import { showCityPinOnce, useCityDiscovery, useCityPin } from "../lib/city-pin";
import { SHIPPER_PARCEL_STOP_NAMES } from "@avoria/contracts";
import { cityHour, jobPinStatus } from "../lib/city-discovery";
import { closestRouteSegment, remainingRouteMeters, useCityRoute } from "../hooks/use-city-route";
import { useJobPins } from "../hooks/use-job-pins";
import { useCityTrip } from "../hooks/use-city-trip";

export { CityMap2D } from "./CityMap2D";
export { fitWidthZoom, mapIcon, poiCategory, POI_IMAGES, type MapFilter, type MapMode } from "./city-map-view";

// Khớp màu trong poiPinColor
const LEGEND = [
  ["#f2a93b", "Mua bán"],
  ["#46b6c9", "Nghỉ chân"],
  ["#a882eb", "Dịch vụ"],
  ["#58c44a", "Cổng về vườn"],
] as const;
const NO_LEGS: readonly (readonly Point[])[] = [];

const SCALE_BAR_MAX_PX = 90;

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
  shipperStop,
  shipperParcelPoint,
  npcRideRoute,
  indoorPoi,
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
  /** Vòng xanh Crab phải dừng; dẫn đường tới đây thay vì cửa POI. */
  shipperStop?: Point | null;
  shipperParcelPoint?: Point | null;
  npcRideRoute?: Point[];
  /** Mã địa điểm khi người chơi đang ở trong phòng của nó. */
  indoorPoi?: string;
}) {
  const [fullMode, setFullMode] = useState<MapMode>("all");
  const pinned = useCityPin();
  const discovery = useCityDiscovery();
  const jobs = useJobPins(level, discovery?.daily);
  const [drawerOpen, setDrawerOpen] = useState(() => typeof window !== "undefined" && window.innerWidth >= 900);
  // thẻ công trình chỉ hiện sau khi người chơi chọn 1 địa điểm (không che bản đồ lúc mới mở)
  const [cardOpen, setCardOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [requestedZoom, setZoom] = useState(1);
  const [boxWidth, setBoxWidth] = useState(0);
  const [pan, setPan] = useState({
    x: WORLD_CONFIG.origin.x + WORLD_CONFIG.width / 2,
    y: WORLD_CONFIG.origin.y + WORLD_CONFIG.height / 2,
  });
  const [boxAspect, setBoxAspect] = useState(1.78);
  // Mức tối thiểu để lấp ngang màn hình chỉ áp dụng cho chiều xoay hiện tại.
  const zoom = Math.max(requestedZoom, fitWidthZoom(boxAspect));
  const [filter, setFilter] = useState<MapFilter>("all");
  const [search, setSearch] = useState("");
  const [localTarget, setLocalTarget] = useState<string | null>(null);
  const [selectedPoi, setSelectedPoi] = useState<PoiDef | null>(null);
  const [pinnedSelection, setPinnedSelection] = useState(false);
  const [routedPoi, setRoutedPoi] = useState<PoiDef | null>(null);
  const [streetPos, setPos] = useState({
    x: initialPos.x,
    y: initialPos.y,
    heading: 0,
    riding: false,
    rotation: { at: initialPos, degrees: 0 },
  });
  // Toạ độ trong phòng không thuộc phố: bản đồ và chỉ đường tính từ cửa tiệm.
  const pos = useMemo(() => {
    const at = CITY_NAVIGATION_POIS.find((p) => p.code === indoorPoi)?.at;
    return at ? { x: at.x, y: at.y, heading: 0, riding: false, rotation: { at, degrees: 0 } } : streetPos;
  }, [indoorPoi, streetPos]);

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
        if (legendOpen) setLegendOpen(false);
        else onMapOpenChange(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [legendOpen, mapOpen, onMapOpenChange]);

  useEffect(() => {
    if (!mapOpen) setLegendOpen(false);
  }, [mapOpen]);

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

  const parcelX = shipperParcelPoint?.x;
  const parcelY = shipperParcelPoint?.y;
  const parcelPoi = useMemo<PoiDef | null>(() => {
    if (!shipperTarget || parcelX === undefined || parcelY === undefined) return null;
    const at = { x: parcelX, y: parcelY };
    const zoneId = zoneAt(at);
    return zoneId ? { at, code: shipperTarget, name: SHIPPER_PARCEL_STOP_NAMES[shipperTarget] ?? "Điểm giao quà", zoneId, radius: 0, minLevel: 0 } : null;
  }, [parcelX, parcelY, shipperTarget]);
  const target = parcelPoi?.code === targetCode ? parcelPoi : routedPoi?.code === targetCode
    ? routedPoi
    : (CITY_NAVIGATION_POIS.find((p) => p.code === targetCode) ?? null);
  const selected = selectedPoi ?? target ?? CITY_MAP_POIS[0]!;
  const selectedIsTarget = target?.code === selected.code &&
    target.at.x === selected.at.x && target.at.y === selected.at.y;

  // Lộ trình nhiều chặng: chặng đầu đi cùng `targetCode`, đến nơi thì chuyển sang chặng kế.
  const trip = useCityTrip({ inCity, target, targetCode, setTargetCode, setRoutedPoi, onNotice });

  useEffect(() => {
    if (routedPoi && routedPoi.code !== targetCode) setRoutedPoi(null);
  }, [routedPoi, targetCode]);

  const gpsSound = useSetting("gpsSound");
  const lastGuidanceCue = useRef<string | undefined>(undefined);
  const stopX = shipperStop?.x;
  const stopY = shipperStop?.y;
  const stop = useMemo(() => stopX === undefined || stopY === undefined ? undefined : { x: stopX, y: stopY }, [stopX, stopY]);
  const parking = target?.code === shipperTarget
    ? stop ?? (pos.riding && shipperDoorDropoff ? target?.shipperDoor?.parking : undefined)
    : undefined;
  const cityRoute = useCityRoute(inCity && !npcRideRoute ? target : null, pos.x, pos.y, pos.riding, parking);
  const activeRoute = npcRideRoute ?? cityRoute;
  const routeTarget = npcRideRoute ? null : parking && target ? { ...target, at: parking } : target;
  const previewTarget = mapOpen && !selectedIsTarget && !pinnedSelection ? selected : null;
  const previewRoute = useCityRoute(previewTarget, pos.x, pos.y, pos.riding);
  // Các chặng sau chỉ là xem trước: dùng tuyến đi bộ cố định và chỉ tính lại khi đổi ghim,
  // vì một tuyến đi bộ tốn khoảng 70 ms trên luồng chính, không nên tính lại mỗi lần lên/xuống xe.
  const [nextLegs, setNextLegs] = useState<readonly (readonly Point[])[]>(NO_LEGS);
  useEffect(() => {
    setNextLegs(trip.stops.slice(1).map((stop, index) => findCityNavigationRoute(trip.stops[index]!.at, stop.at, false, stop.code)));
  }, [trip.stops]);

  useEffect(() => {
    if (!inCity || !target || parking || npcRideRoute || target === parcelPoi) return;
    if (hasReachedCityNavigationTarget(pos, target, pos.riding, activeRoute)) {
      const next = trip.arrive();
      const cue = `delivery:${target.code}`;
      if (gpsSound && (target.code !== shipperTarget || lastGuidanceCue.current !== cue)) playSfx("bell");
      if (target.code === shipperTarget) lastGuidanceCue.current = cue;
      onNotice?.(next ? `Đã tới ${target.name} · Chặng tiếp: ${next.name}` : `Đã tới ${target.name}`);
    }
  }, [inCity, target, pos, activeRoute, gpsSound, shipperTarget, onNotice, trip.arrive, parking, parcelPoi, npcRideRoute]);

  const nextSegment = closestRouteSegment(pos, activeRoute).next;
  const direction = routeTarget && upcomingTurn(pos, activeRoute, nextSegment);
  useEffect(() => {
    if (!inCity || (!target && !shipperTarget)) {
      lastGuidanceCue.current = undefined;
      return;
    }
    const delivery = shipperTarget ? CITY_MAP_POIS.find((poi) => poi.code === shipperTarget) : undefined;
    const turn = activeRoute[nextSegment];
    let cue: string | undefined;
    if (delivery && hasReachedCityNavigationTarget(pos, delivery, pos.riding, [])) {
      cue = `delivery:${delivery.code}`;
    } else if (target && turn && direction) {
      cue = `${target.code}:${turn.x},${turn.y}`;
    }
    if (!cue || cue === lastGuidanceCue.current) return;
    lastGuidanceCue.current = cue;
    if (gpsSound) playSfx("bell");
  }, [inCity, target, shipperTarget, pos, activeRoute, nextSegment, direction, gpsSound]);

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
      ? remainingRouteMeters(pos, activeRoute, nextSegment)
      : routeTarget
        ? distance(pos, routeTarget.at)
        : 0;
  const selectedDist = selectedIsTarget
    ? routeDist
    : previewRoute.length >= 2
      ? remainingRouteMeters(pos, previewRoute)
      : distance(pos, selected.at);

  const nextWaypoint = activeRoute[nextSegment] ?? routeTarget?.at ?? pos;
  const arrowDeg = routeTarget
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
        setZoom(1);
        setPan({ x: WORLD_CONFIG.origin.x + WORLD_CONFIG.width / 2, y: pos.y });
      } else {
        setZoom(6);
        setPan(focus ?? { x: pos.x, y: pos.y });
      }
    },
    [pos.x, pos.y],
  );

  const changeZoom = (factor: number) => {
    setZoom((z) => {
      const fit = fitWidthZoom(boxAspect);
      const next = clamp(Number((Math.max(z, fit) * factor).toFixed(2)), fit, 16);
      if (next <= fit * 1.05) {
        setFullMode("all");
        return 1;
      }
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
    trip.routeTo(poi);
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
            target={routeTarget}
            route={activeRoute}
            routeDist={routeDist}
            level={level}
            marks={marks}
            stops={trip.stops}
            nextLegs={nextLegs}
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

          {routeTarget && (
            <div className={direction ? "cm-route-card turning" : "cm-route-card"} role="status">
              <img
                src={`/icons/gps-${direction || "straight"}.webp`}
                alt={direction === "left" ? "Sắp rẽ trái" : direction === "right" ? "Sắp rẽ phải" : "Hướng đi"}
                width={30}
                height={30}
                style={{ transform: direction ? undefined : `rotate(${arrowDeg}deg)` }}
              />
              <div className="cm-route-txt">
                {trip.stops.length > 1 && (
                  <small className="cm-route-trip">Lộ trình {trip.stops.length} chặng</small>
                )}
                <b>
                  {routeTarget.name}
                  {/* Màn thấp thay dòng "Lộ trình" bằng số chặng còn lại cạnh tên */}
                  {trip.stops.length > 1 && (
                    <span
                      className="cm-route-more num"
                      title={`Còn ${trip.stops.length - 1} chặng nữa`}
                    >
                      +{trip.stops.length - 1}
                    </span>
                  )}
                </b>
                <small className="num">
                  Còn {formatDistance(routeDist)}
                  <span className="cm-route-eta"> · {formatWalkBikeEta(routeDist, level)}</span>
                </small>
              </div>
              <button
                type="button"
                className="cm-route-x"
                onClick={() => trip.cancel()}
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

                <div className="cm-head-tools">
                  <button
                    type="button"
                    className="cm-info"
                    aria-label="Chú thích bản đồ"
                    aria-expanded={legendOpen}
                    aria-controls="city-map-legend"
                    onClick={() => setLegendOpen((open) => !open)}
                  >
                    i
                  </button>
                  <button
                    type="button"
                    className="gpn-x cm-close"
                    onClick={() => onMapOpenChange(false)}
                    aria-label="Đóng bản đồ"
                  >
                    ✕
                  </button>
                </div>
              </header>

              {/* Sân khấu bản đồ rộng 100%, ngăn kéo danh sách chỉ trượt ra khi cần */}
              <div className="cm-stage" onPointerDown={() => setLegendOpen(false)}>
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
                    target={routeTarget}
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
                      setZoom((z) => Math.max(Math.max(z, fitWidthZoom(boxAspect)) * 2.2, 4));
                      setPan(at);
                    }}
                    onPickPoi={pickPoi}
                    stops={trip.stops}
                    nextLegs={nextLegs}
                  />
                </div>
                <ul id="city-map-legend" className="cm-legend" aria-label="Chú thích màu địa điểm">
                  {LEGEND.map(([color, label]) => (
                    <li key={label}><i style={{ background: color }} />{label}</li>
                  ))}
                  {boxWidth > 0 && (() => {
                    // Một đơn vị thế giới tương ứng một mét trên thước.
                    const bar = scaleBar(computeViewBox(pan.x, pan.y, zoom, boxAspect).vw / boxWidth, SCALE_BAR_MAX_PX);
                    return (
                      <li className="cm-scalebar" aria-label={`Tỉ lệ ${formatDistance(bar.meters)}`}>
                        <b style={{ width: bar.px }} />
                        {formatDistance(bar.meters)}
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
                          const d = distance(pos, p.at);
                          const active = selected.code === p.code;
                          const locked = p.minLevel > level;
                          const routingHere = target?.code === p.code;
                          const stopAt = trip.stops.findIndex((stop) => stop.code === p.code);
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
                                  {stopAt >= 0 ? ` · Chặng ${stopAt + 1} của lộ trình` : ""}
                                </small>
                                {jobs.filter((job) => job.poi.code === p.code).map((job) => (
                                  <small key={job.job}>{job.name} · {jobPinStatus(job)}</small>
                                ))}
                              </div>
                              <span
                                className={`cm-item-dist num${routingHere ? " routing" : ""}`}
                              >
                                {locked && <GiPadlock aria-hidden />}
                                {routingHere ? "Đang dẫn" : formatDistance(d)}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </aside>
                )}

                {/* Thẻ công trình đang chọn: nổi giữa phía trên, chỉ khi đã bấm chọn địa điểm */}
                {cardOpen && (
                  <CityPoiCard
                    poi={selected}
                    zone={ZONES[selected.zoneId].name}
                    distance={formatDistance(selectedDist)}
                    eta={formatWalkBikeEta(selectedDist, level)}
                    guide={poiGuideCard(selected, discovery?.hour ?? cityHour())}
                    stopIndex={trip.stops.findIndex((stop) => stop.code === selected.code)}
                    isTarget={selectedIsTarget}
                    tripFull={trip.full}
                    onRoute={() => startRoute(selected)}
                    onAddStop={() => trip.addStop(selected)}
                    onRemoveStop={() => trip.removeStop(selected.code)}
                    onCancel={() => trip.cancel()}
                    onClose={() => setCardOpen(false)}
                  />
                )}

                <CityTripStrip
                  stops={trip.stops}
                  leadCode={routeTarget?.code ?? null}
                  onRemove={trip.removeStop}
                  onCancel={trip.cancel}
                />

                <CityMapControls
                  fullMode={fullMode}
                  switchMode={switchMode}
                  changeZoom={changeZoom}
                  zoomRatio={zoom / fitWidthZoom(boxAspect)}
                />
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
