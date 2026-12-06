"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  POIS,
  SPAWN_POINT,
  ZONES,
  distance,
  findCityNavigationRoute,
  routeLength,
} from "@avoria/game-config";
import type { GameBridge } from "@avoria/game-client/bridge";
import {
  CityMap2D,
  POI_IMAGES,
  fitWidthZoom,
  formatKm,
  formatWalkBikeEta,
} from "./CityPoiNav";
import { GiCar, GiCardboardBox, GiHouse, GiTiedScroll, Icon } from "./icons";
import { useEscape } from "../hooks/use-escape";
import { useJobPins } from "../hooks/use-job-pins";
import { useCityPin } from "../lib/city-pin";
import { jobPinStatus } from "../lib/city-discovery";
import { matchesMapFilter } from "./city-map-view";
import { PhoneEventsCard } from "./PhoneEventsCard";
import {
  PhoneAppOverview,
  type PhoneOverviewApp,
} from "./play/PhoneAppOverview";

export type PhoneApp =
  | PhoneOverviewApp
  | "seeds"
  | "sell"
  | "orders"
  | "friends"
  | "mail"
  | "map"
  | "events"
  | "guild";

const PHONE_SCREENS: Partial<Record<PhoneApp, PhoneOverviewApp | "map">> = {
  map: "map",
  shipper: "shipper",
  market: "market",
  home: "home",
  quest: "quest",
  garage: "garage",
};

export function phoneAppScreen(app: PhoneApp) {
  return PHONE_SCREENS[app] ?? (app === "events" ? "events" : "panel");
}

type AppSpec = {
  id: PhoneApp;
  icon: () => React.ReactNode;
  tone: string;
  label: string;
};

const HOME_APPS: AppSpec[] = [
  {
    id: "seeds",
    icon: () => <Icon.appSeeds />,
    tone: "ph-t-green",
    label: "Hạt Giống",
  },
  {
    id: "sell",
    icon: () => <Icon.appSell />,
    tone: "ph-t-gold",
    label: "Thu Mua",
  },
  {
    id: "orders",
    icon: () => <Icon.appOrders />,
    tone: "ph-t-amber",
    label: "Đơn Hàng",
  },
  {
    id: "shipper",
    icon: () => <GiCardboardBox />,
    tone: "ph-t-teal",
    label: "Shipper",
  },
  {
    id: "events",
    icon: () => <Icon.appEvents />,
    tone: "ph-t-purple",
    label: "Sự Kiện",
  },
  {
    id: "home",
    icon: () => <GiHouse />,
    tone: "ph-t-green",
    label: "Vườn & Thú",
  },
  {
    id: "garage",
    icon: () => <GiCar />,
    tone: "ph-t-blue",
    label: "Lán Xe",
  },
  {
    id: "guild",
    icon: () => <Icon.guild />,
    tone: "ph-t-teal",
    label: "Hợp tác xã",
  },
  {
    id: "market",
    icon: () => <Icon.market />,
    tone: "ph-t-gold",
    label: "Ví & Chợ",
  },
  {
    id: "quest",
    icon: () => <GiTiedScroll />,
    tone: "ph-t-amber",
    label: "Nhiệm vụ",
  },
];

const DOCK_APPS: AppSpec[] = [
  {
    id: "friends",
    icon: () => <Icon.appFriends />,
    tone: "ph-t-blue",
    label: "Bạn Bè",
  },
  {
    id: "mail",
    icon: () => <Icon.appMail />,
    tone: "ph-t-rose",
    label: "Hộp Thư",
  },
  {
    id: "map",
    icon: () => <Icon.map />,
    tone: "ph-t-teal",
    label: "Bản Đồ",
  },
];

function getVnClock() {
  const h = (Date.now() / 3_600_000 + 7) % 24;
  return {
    text: `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.floor((h % 1) * 60)).padStart(2, "0")}`,
    night: h < 5.5 || h >= 18.5,
  };
}

interface PhonePosition {
  x: number;
  y: number;
  heading?: number;
  riding?: boolean;
}

interface PhonePanelProps {
  onClose: () => void;
  onOpenApp: (app: PhoneApp) => void;
  badges: Partial<Record<PhoneApp, number>>;
  bridge: GameBridge;
  inCity: boolean;
  level: number;
  initialPos?: PhonePosition;
  targetCode: string | null;
  onTargetCodeChange: (code: string | null) => void;
  onNotice: (msg: string) => void;
  onEventsChanged?: () => void;
  overview: Omit<
    React.ComponentProps<typeof PhoneAppOverview>,
    "app" | "nearestPois" | "onNavigate"
  >;
}

export function PhonePanel({
  onClose,
  onOpenApp,
  badges,
  bridge,
  inCity,
  level,
  initialPos = SPAWN_POINT,
  targetCode,
  onTargetCodeChange,
  onNotice,
  onEventsChanged,
  overview,
}: PhonePanelProps) {
  const [screen, setScreen] = useState<PhoneOverviewApp | "map" | null>(null);
  const [page, setPage] = useState(0);
  const [mapMode, setMapMode] = useState<"near" | "all">("near");
  const [jobsOnly, setJobsOnly] = useState(false);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const pinned = useCityPin();
  const jobs = useJobPins(level, overview.daily);
  const [pos, setPos] = useState({
    x: initialPos.x,
    y: initialPos.y,
    heading: initialPos.heading ?? 0,
    riding: initialPos.riding ?? false,
  });

  const pagerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    x: number;
    scrollLeft: number;
    moved: boolean;
  } | null>(null);
  useEscape(onClose);
  const clock = getVnClock();

  useEffect(() => {
    return bridge.onEvent((ev) => {
      if (ev.type === "cityMove") {
        setPos({ x: ev.x, y: ev.y, heading: ev.heading, riding: !!ev.riding });
      }
    });
  }, [bridge]);

  const goPage = (idx: number) => {
    const el = pagerRef.current;
    if (!el) return;
    el.scrollTo({ left: idx * el.clientWidth, behavior: "smooth" });
    setPage(idx);
  };

  const openApp = (id: PhoneApp) => {
    if (dragRef.current?.moved) return;
    const destination = phoneAppScreen(id);
    if (destination === "events") goPage(1);
    else if (destination === "panel") onOpenApp(id);
    else {
      setPage(0);
      setScreen(destination);
    }
  };

  const nearbyList = useMemo(
    () => POIS.filter((poi) => matchesMapFilter(poi.code, screen === "map" && jobsOnly ? "jobs" : "all"))
      .sort((a, b) => distance(pos, a.at) - distance(pos, b.at)),
    [pos, jobsOnly, screen],
  );
  const target = targetCode
    ? (POIS.find((p) => p.code === targetCode) ?? null)
    : null;
  const selected = nearbyList.find((p) => p.code === (selectedCode ?? target?.code ?? pinned?.poi.code)) ?? nearbyList[0]!;

  const posKeyX = Math.round(pos.x);
  const posKeyY = Math.round(pos.y);
  const driving = pos.riding;

  const route = useMemo(() => {
    if (!target || screen !== "map") return [];
    return findCityNavigationRoute({ x: posKeyX, y: posKeyY }, target.at, driving, target.code);
  }, [target, screen, posKeyX, posKeyY, driving]);

  const previewRoute = useMemo(() => {
    if (screen !== "map" || (!selectedCode && pinned && !target)) return [];
    return findCityNavigationRoute({ x: posKeyX, y: posKeyY }, selected.at, driving, selected.code);
  }, [screen, selected, posKeyX, posKeyY, driving, selectedCode, pinned, target]);

  const selectedDist =
    previewRoute.length >= 2
      ? Math.round(routeLength(previewRoute))
      : Math.round(distance(pos, selected.at));

  const navigate = (code: string | null) => {
    if (!inCity) {
      onNotice("Ra ngoài phố để bật chỉ đường.");
      return false;
    }
    onTargetCodeChange(code);
    return true;
  };
  const appTitle =
    screen === "map"
      ? "Avoria Maps"
      : HOME_APPS.find((app) => app.id === screen)?.label;

  return (
    <div className="gpn-overlay">
      <section
        className="ph-frame"
        role="dialog"
        aria-modal="true"
        aria-label="Điện thoại"
      >
        <span className="ph-side-btn ph-vol-up" aria-hidden />
        <span className="ph-side-btn ph-vol-dn" aria-hidden />
        <span className="ph-side-btn ph-pwr" aria-hidden />

        <button
          type="button"
          className="ph-close"
          onClick={onClose}
          aria-label="Đóng"
        >
          ✕
        </button>

        <div className="ph-bezel">
          <div className={screen ? "ph-screen ph-screen-app" : "ph-screen"}>
            <div className="ph-top-bar num">
              <span className="ph-time">{clock.text}</span>
              <span className="ph-island" aria-hidden>
                <i className="ph-cam" />
              </span>
              <span className="ph-sig">
                5G <i className="ph-bat" />
              </span>
            </div>

            {screen ? (
              <div
                className={screen === "map" ? "ph-map-app" : "ph-inline-app"}
              >
                <div className="ph-map-head">
                  <button
                    type="button"
                    className="ph-map-back"
                    onClick={() => setScreen(null)}
                  >
                    ‹ Về
                  </button>
                  <b>{appTitle}</b>
                  <button
                    type="button"
                    className="ph-map-exp"
                    onClick={() => onOpenApp(screen)}
                  >
                    ⤢ Phóng to
                  </button>
                </div>
                {screen === "map" ? (
                  <>
                    <div className="cm-filters ph-map-filters">
                      <button type="button" aria-pressed={!jobsOnly} className={!jobsOnly ? "active" : ""} onClick={() => setJobsOnly(false)}>Tất cả</button>
                      <button type="button" aria-pressed={jobsOnly} className={jobsOnly ? "active" : ""} onClick={() => setJobsOnly(true)}>Việc làm</button>
                    </div>
                    <div className="ph-map-view">
                      <CityMap2D
                        center={
                          mapMode === "near" && !selectedCode && !pinned && !jobsOnly
                            ? pos
                            : selected.at
                        }
                        zoom={mapMode === "near" ? 6 : fitWidthZoom(260 / 185)}
                        aspect={260 / 185}
                        pos={pos}
                        target={target}
                        selected={selected}
                        route={route}
                        previewRoute={previewRoute}
                        level={level}
                        filter={jobsOnly ? "jobs" : "all"}
                        interactive
                        showPoiArt
                        pinScale={2.6}
                        streetScale={mapMode === "near" ? 3.2 : 0}
                        onPickPoi={(p) => setSelectedCode(p.code)}
                      />
                      <button
                        type="button"
                        className="ph-map-mode"
                        onClick={() => {
                          if (mapMode === "all") setSelectedCode(null);
                          setMapMode(mapMode === "near" ? "all" : "near");
                        }}
                      >
                        {mapMode === "near" ? "Toàn khu" : "Quanh tôi"}
                      </button>
                    </div>

                    <div className="ph-map-card">
                      {POI_IMAGES[selected.code] && (
                        <img
                          src={POI_IMAGES[selected.code]}
                          alt=""
                          className="ph-map-thumb"
                          draggable={false}
                        />
                      )}
                      <div className="ph-map-meta">
                        <strong>{selected.name}</strong>
                        <small className="num">
                          {ZONES[selected.zoneId].name} ·{" "}
                          {formatKm(selectedDist)} (
                          {formatWalkBikeEta(selectedDist, level)})
                        </small>
                      </div>
                      <button
                        type="button"
                        className={`ph-map-go${target?.code === selected.code ? " stop" : ""}`}
                        onClick={() =>
                          navigate(
                            target?.code === selected.code
                              ? null
                              : selected.code,
                          )
                        }
                      >
                        {target?.code === selected.code ? "Dừng" : "Chỉ đường"}
                      </button>
                    </div>
                    <div className="ph-map-list">
                      {nearbyList.map((p) => {
                        const img = POI_IMAGES[p.code];
                        const d = Math.round(distance(pos, p.at));
                        const active = selected.code === p.code;
                        const job = jobs.find((entry) => entry.poi.code === p.code);
                        return (
                          <button
                            key={p.code}
                            type="button"
                            className={`ph-map-row${active ? " active" : ""}`}
                            onClick={() => {
                              setSelectedCode(p.code);
                              setMapMode("near");
                            }}
                          >
                            {img && <img src={img} alt="" draggable={false} />}
                            <span>{p.name}{job && <small>{job.name} · {jobPinStatus(job)}</small>}</span>
                            <small className="num">{formatKm(d)}</small>
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <div className="ph-inline-body">
                    <PhoneAppOverview
                      {...overview}
                      app={screen}
                      nearestPois={nearbyList}
                      onNavigate={(code) => {
                        if (navigate(code)) onClose();
                      }}
                    />
                  </div>
                )}
              </div>
            ) : (
              <>
                <div
                  ref={pagerRef}
                  className="ph-pager"
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    if (el.clientWidth > 0) {
                      setPage(Math.round(el.scrollLeft / el.clientWidth));
                    }
                  }}
                  onPointerDown={(e) => {
                    if (e.pointerType !== "mouse") return;
                    dragRef.current = {
                      x: e.clientX,
                      scrollLeft: e.currentTarget.scrollLeft,
                      moved: false,
                    };
                  }}
                  onPointerMove={(e) => {
                    const d = dragRef.current;
                    if (!d) return;
                    const dx = e.clientX - d.x;
                    if (Math.abs(dx) > 6) d.moved = true;
                    if (d.moved) e.currentTarget.scrollLeft = d.scrollLeft - dx;
                  }}
                  onPointerUp={() => {
                    const d = dragRef.current;
                    if (d?.moved && pagerRef.current) {
                      const el = pagerRef.current;
                      goPage(
                        Math.round(el.scrollLeft / Math.max(1, el.clientWidth)),
                      );
                    }
                    setTimeout(() => {
                      dragRef.current = null;
                    }, 0);
                  }}
                  onPointerCancel={() => {
                    dragRef.current = null;
                  }}
                >
                  {/* Trang 1: Màn hình chính iOS */}
                  <div className="ph-page">
                    <div className="ph-widgets">
                      <div className="ph-wcard">
                        <span
                          className={`ph-wic${clock.night ? " night" : ""}`}
                        >
                          {clock.night ? <Icon.moon /> : <Icon.sun />}
                        </span>
                        <strong>Xóm Vườn</strong>
                        <small>{clock.night ? "Trời tối" : "Ban ngày"}</small>
                      </div>
                      <div className="ph-wcard">
                        <span className="ph-wic sky">
                          <Icon.tip />
                        </span>
                        <strong>Phím nhanh</strong>
                        <small>E tương tác · Shift chạy</small>
                      </div>
                    </div>

                    <div className="ph-grid">
                      {HOME_APPS.map((app) => {
                        const badge = badges[app.id] ?? 0;
                        return (
                          <button
                            key={app.id}
                            type="button"
                            className="ph-app"
                            onClick={() => openApp(app.id)}
                          >
                            <span className={`ph-tile ${app.tone}`}>
                              {app.icon()}
                              {badge > 0 && (
                                <b
                                  className="ph-badge"
                                  aria-label={`${badge} mục cần xem`}
                                >
                                  {badge}
                                </b>
                              )}
                            </span>
                            <strong>{app.label}</strong>
                          </button>
                        );
                      })}
                    </div>

                    <div className="ph-links">
                      <button
                        type="button"
                        className="ph-pill-nav"
                        onClick={() => goPage(1)}
                      >
                        <span>Sự kiện & Mẹo chơi</span>
                        <span aria-hidden>›</span>
                      </button>
                      <a
                        className="ph-pill-nav"
                        href="/gop-y"
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(event) => {
                          if (dragRef.current?.moved) event.preventDefault();
                        }}
                      >
                        <span>Góp ý</span>
                        <span aria-hidden>↗</span>
                      </a>
                    </div>
                  </div>

                  {/* Trang 2: Sự kiện & Mẹo nhanh */}
                  <div className="ph-page">
                    <PhoneEventsCard onChanged={onEventsChanged} />

                    <div className="ph-tips-card">
                      <strong>Mẹo điều khiển</strong>
                      <ul>
                        <li>Phím E: Tương tác nhanh ô đất & NPC</li>
                        <li>Giữ Shift: Chạy nhanh khi đi bộ</li>
                        <li>Phím B: Lên / xuống xe đạp ngoài phố</li>
                        <li>Phím H: Bấm còi hoặc chuông khi đang lái xe</li>
                      </ul>
                    </div>
                  </div>
                </div>

                <div
                  className="ph-dots"
                  role="tablist"
                  aria-label="Trang điện thoại"
                >
                  {[0, 1].map((idx) => (
                    <button
                      key={idx}
                      type="button"
                      role="tab"
                      aria-selected={page === idx}
                      aria-label={`Trang ${idx + 1}`}
                      className={page === idx ? "active" : ""}
                      onClick={() => goPage(idx)}
                    />
                  ))}
                </div>

                <div className="ph-dock">
                  {DOCK_APPS.map((app) => {
                    const badge = badges[app.id] ?? 0;
                    return (
                      <button
                        key={app.id}
                        type="button"
                        className="ph-app dock"
                        onClick={() => openApp(app.id)}
                      >
                        <span className={`ph-tile ${app.tone}`}>
                          {app.icon()}
                          {badge > 0 && (
                            <b
                              className="ph-badge"
                              aria-label={`${badge} mục cần xem`}
                            >
                              {badge}
                            </b>
                          )}
                        </span>
                        <strong>{app.label}</strong>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            <button
              type="button"
              className="ph-home-bar"
              onClick={screen ? () => setScreen(null) : onClose}
              aria-label={screen ? "Quay về màn hình chính" : "Đóng điện thoại"}
              title={screen ? "Màn hình chính" : "Đóng điện thoại"}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
