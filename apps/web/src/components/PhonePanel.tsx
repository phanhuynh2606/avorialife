"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { RIDE_DESTINATION, type RideDestination } from "@avoria/contracts";
import {
  CITY_MAP_POIS,
  SPAWN_POINT,
  ZONES,
  distance,
  formatDistance,
  findCityNavigationRoute,
  routeLength,
} from "@avoria/game-config";
import type { GameBridge } from "@avoria/game-client/bridge";
import {
  CityMap2D,
  POI_IMAGES,
  fitWidthZoom,
} from "./CityPoiNav";
import { Icon, VehIcon } from "./icons";
import { useEscape } from "../hooks/use-escape";
import { useJobPins } from "../hooks/use-job-pins";
import { formatWalkBikeEta } from "../lib/city-navigation";
import { useCityPin } from "../lib/city-pin";
import { jobPinStatus } from "../lib/city-discovery";
import { matchesMapFilter } from "./city-map-view";
import { PhoneEventsCard } from "./PhoneEventsCard";
import { PhoneSettings, usePhoneWallpaper, wallpaperUrl } from "./play/PhoneSettings";
import styles from "./PhonePanel.module.css";
import type { DailyQuestResponse } from "./QuestPanel";

export const PHONE_APP = {
  CRAB: "crab",
  EVENTS: "events",
  FARM: "home",
  GARAGE: "garage",
  GUILD: "guild",
  WALLET: "wallet",
  MAP: "map",
  SETTINGS: "settings",
} as const;
export type PhoneApp = (typeof PHONE_APP)[keyof typeof PHONE_APP];

interface AppSpec {
  id: PhoneApp;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
  label: string;
  brand: string;
  tagline: string;
}

const HOME_APPS: AppSpec[] = [
  { id: PHONE_APP.CRAB, icon: Icon.crab, tone: "ph-t-rose", label: "Crab", brand: "Crab Tài xế", tagline: "Giao nhanh, chạy an toàn" },
  {
    id: PHONE_APP.EVENTS,
    icon: Icon.appEvents,
    tone: "ph-t-purple",
    label: "Sự Kiện",
    brand: "Sự Kiện Xóm",
    tagline: "Lễ hội và nhiệm vụ hôm nay",
  },
  {
    id: PHONE_APP.FARM,
    icon: Icon.appHome,
    tone: "ph-t-green",
    label: "Vườn & Thú",
    brand: "Nhà Vườn",
    tagline: "Cây trồng, chuồng trại, thú cưng",
  },
  { id: PHONE_APP.GARAGE, icon: Icon.appGarage, tone: "ph-t-blue", label: "Lán Xe", brand: "Lán Xe", tagline: "Xe của bạn, xăng và pin" },
  {
    id: PHONE_APP.GUILD,
    icon: Icon.guild,
    tone: "ph-t-teal",
    label: "Hợp tác xã",
    brand: "Hợp tác xã",
    tagline: "Cùng xóm làm giàu",
  },
  { id: PHONE_APP.WALLET, icon: Icon.coin, tone: "ph-t-gold", label: "Ví & Chợ", brand: "Ví & Chợ", tagline: "Sao kê và Chợ trời" },
  { id: PHONE_APP.SETTINGS, icon: Icon.settings, tone: styles.gray ?? "", label: "Cài đặt", brand: "Cài đặt", tagline: "Hình nền điện thoại" },
];
const MAP_APP: AppSpec = {
  id: PHONE_APP.MAP,
  icon: Icon.map,
  tone: "ph-t-teal",
  label: "Bản Đồ",
  brand: "Avoria Maps",
  tagline: "Tìm đường quanh phố",
};
const DOCK_APPS = [PHONE_APP.CRAB, PHONE_APP.FARM] as const;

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
  initialApp?: PhoneApp;
  onClose: () => void;
  crabBadge?: boolean;
  crabLocked?: boolean;
  badges?: Partial<Record<PhoneApp, number>>;
  bridge: GameBridge;
  inCity: boolean;
  level: number;
  initialPos?: PhonePosition;
  targetCode: string | null;
  onTargetCodeChange: (code: string | null) => void;
  onNotice: (msg: string) => void;
  onRideDestination?: (destination: RideDestination) => void;
  onEventsChanged?: () => void;
  daily: DailyQuestResponse | null;
  apps: Record<
    Exclude<PhoneApp, typeof PHONE_APP.CRAB | typeof PHONE_APP.MAP | typeof PHONE_APP.EVENTS | typeof PHONE_APP.SETTINGS>,
    React.ReactNode
  > & {
    [PHONE_APP.CRAB]: (onPickMap: () => void) => React.ReactNode;
  };
}

export function PhonePanel({
  initialApp,
  onClose,
  crabBadge,
  crabLocked,
  badges,
  bridge,
  inCity,
  level,
  initialPos = SPAWN_POINT,
  targetCode,
  onTargetCodeChange,
  onNotice,
  onRideDestination,
  onEventsChanged,
  daily,
  apps,
}: PhonePanelProps) {
  const [currentApp, setCurrentApp] = useState<PhoneApp | null>(initialApp ?? null);
  const [expanded, setExpanded] = useState(false);
  const [pickingRide, setPickingRide] = useState(false);
  const screen = pickingRide ? PHONE_APP.MAP : currentApp;
  const mapRef = useRef<HTMLDivElement>(null);
  const [mapAspect, setMapAspect] = useState(260 / 185);
  const [wallpaper, setWallpaper] = usePhoneWallpaper();
  const [mapMode, setMapMode] = useState<"near" | "all">("near");
  const [jobsOnly, setJobsOnly] = useState(false);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const pinned = useCityPin();
  const jobs = useJobPins(level, daily);
  const [pos, setPos] = useState({
    x: initialPos.x,
    y: initialPos.y,
    heading: initialPos.heading ?? 0,
    riding: initialPos.riding ?? false,
  });

  useEscape(pickingRide ? () => setPickingRide(false) : onClose);
  const clock = getVnClock();

  useEffect(() => {
    return bridge.onEvent((ev) => {
      if (ev.type === "cityMove") {
        setPos({ x: ev.x, y: ev.y, heading: ev.heading, riding: !!ev.riding });
      }
    });
  }, [bridge]);

  useEffect(() => {
    const view = mapRef.current;
    if (!view) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.height > 0) {
        setMapAspect(entry.contentRect.width / entry.contentRect.height);
      }
    });
    observer.observe(view);
    return () => observer.disconnect();
  }, [screen]);

  const nearbyList = useMemo(
    () =>
      CITY_MAP_POIS.filter((poi) =>
        matchesMapFilter(
          poi.code,
          screen === PHONE_APP.MAP && jobsOnly ? "jobs" : "all",
        ),
      ).sort((a, b) => distance(pos, a.at) - distance(pos, b.at)),
    [pos, jobsOnly, screen],
  );
  const target = targetCode
    ? (CITY_MAP_POIS.find((p) => p.code === targetCode) ?? null)
    : null;
  const selected =
    nearbyList.find(
      (p) => p.code === (selectedCode ?? target?.code ?? pinned?.poi.code),
    ) ?? nearbyList[0]!;

  const posKeyX = Math.round(pos.x);
  const posKeyY = Math.round(pos.y);
  const driving = pos.riding;

  const route = useMemo(() => {
    if (!target || screen !== PHONE_APP.MAP) return [];
    return findCityNavigationRoute(
      { x: posKeyX, y: posKeyY },
      target.at,
      driving,
      target.code,
    );
  }, [target, screen, posKeyX, posKeyY, driving]);

  const previewRoute = useMemo(() => {
    if (screen !== PHONE_APP.MAP || (!selectedCode && pinned && !target))
      return [];
    return findCityNavigationRoute(
      { x: posKeyX, y: posKeyY },
      selected.at,
      driving,
      selected.code,
    );
  }, [
    screen,
    selected,
    posKeyX,
    posKeyY,
    driving,
    selectedCode,
    pinned,
    target,
  ]);

  const selectedDist =
    previewRoute.length >= 2
      ? routeLength(previewRoute)
      : distance(pos, selected.at);

  const navigate = (code: string | null) => {
    if (!inCity) return onNotice("Ra ngoài phố để bật chỉ đường.");
    onTargetCodeChange(code);
  };
  const back = () => {
    if (pickingRide) {
      setPickingRide(false);
      return;
    }
    setExpanded(false);
    setCurrentApp(null);
  };
  const chooseRideDestination = (destination: RideDestination) => {
    onRideDestination?.(destination);
    setPickingRide(false);
  };
  const app = screen === PHONE_APP.MAP ? MAP_APP : HOME_APPS.find((spec) => spec.id === screen);

  return (
    <div className="gpn-overlay ph-overlay">
      <section
        className={expanded ? "ph-frame ph-expanded" : "ph-frame"}
        role="dialog"
        aria-modal="true"
        aria-label="Điện thoại"
      >
        <span className="ph-side-btn ph-volume" aria-hidden />
        <span className="ph-side-btn ph-power" aria-hidden />
        <button type="button" className="ph-close" onClick={onClose} aria-label="Đóng điện thoại">
          ×
        </button>
          <div
            className={screen ? "ph-screen" : `ph-screen ${styles.wall}`}
            data-app={screen ?? undefined}
            style={screen ? undefined : { "--ph-wall": `url(${wallpaperUrl(wallpaper)})` } as React.CSSProperties}
          >
            <div className="ph-top-bar">
              <time className="num">{clock.text}</time>
              <span className="ph-island" aria-hidden />
              <span className="ph-sig" aria-hidden>
                <i className="ph-bars"><b /><b /><b /><b /></i>
                <i className="ph-wifi"><b /></i>
                <i className="ph-bat" />
              </span>
            </div>

            {screen ? (
              <div
                className={
                  screen === PHONE_APP.MAP ? "ph-map-app" : "ph-inline-app"
                }
              >
                <header className="ph-map-head">
                  <button
                    type="button"
                    className="ph-map-back"
                    onClick={back}
                    aria-label={pickingRide ? "Về Crab" : "Về màn hình chính"}
                  >
                    <span aria-hidden>‹</span> Về
                  </button>
                  <h2 title={pickingRide ? "Chạm điểm bất kỳ trên bản đồ" : app?.tagline}>
                    {pickingRide ? "Chọn điểm đến" : app?.brand}
                  </h2>
                  <button
                    type="button"
                    className="ph-map-exp"
                    onClick={() => setExpanded(!expanded)}
                    aria-label={expanded ? "Thu nhỏ" : "Phóng to"}
                  >
                    <span aria-hidden>{expanded ? "⤡" : "⤢"}</span>
                  </button>
                </header>
                {screen === PHONE_APP.MAP ? (
                  <>
                    <div className="cm-filters ph-map-filters">
                      <button
                        type="button"
                        aria-pressed={!jobsOnly}
                        className={!jobsOnly ? "active" : ""}
                        onClick={() => setJobsOnly(false)}
                      >
                        Tất cả
                      </button>
                      <button
                        type="button"
                        aria-pressed={jobsOnly}
                        className={jobsOnly ? "active" : ""}
                        onClick={() => setJobsOnly(true)}
                      >
                        Việc làm
                      </button>
                    </div>
                    <div className="ph-map-view" ref={mapRef}>
                      <CityMap2D
                        center={
                          mapMode === "near" &&
                          !selectedCode &&
                          !pinned &&
                          !jobsOnly
                            ? pos
                            : selected.at
                        }
                        zoom={mapMode === "near" ? 6 : fitWidthZoom(mapAspect)}
                        aspect={mapAspect}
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
                        onPickPoint={pickingRide ? (point) => chooseRideDestination({ kind: RIDE_DESTINATION.PIN, ...point }) : undefined}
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
                          {formatDistance(selectedDist)} (
                          {formatWalkBikeEta(selectedDist, level)})
                        </small>
                      </div>
                      <button
                        type="button"
                        className={`ph-map-go${!pickingRide && target?.code === selected.code ? " stop" : ""}`}
                        onClick={() => {
                          if (pickingRide) chooseRideDestination({ kind: RIDE_DESTINATION.POI, code: selected.code });
                          else navigate(target?.code === selected.code ? null : selected.code);
                        }}
                      >
                        {pickingRide ? "Chọn điểm này" : target?.code === selected.code ? "Dừng" : "Chỉ đường"}
                      </button>
                    </div>
                    <div className="ph-map-list">
                      {nearbyList.map((p) => {
                        const img = POI_IMAGES[p.code];
                        const d = distance(pos, p.at);
                        const active = selected.code === p.code;
                        const job = jobs.find(
                          (entry) => entry.poi.code === p.code,
                        );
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
                            <span>
                              {p.name}
                              {job && (
                                <small>
                                  {job.name} · {jobPinStatus(job)}
                                </small>
                              )}
                            </span>
                            <small className="num">{formatDistance(d)}</small>
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <div className="ph-inline-body" data-phone-app={screen} key={screen}>
                    {screen === PHONE_APP.EVENTS ? (
                      <>
                        {daily && (
                          <article>
                            <strong>Nhiệm vụ hôm nay</strong>
                            {daily.daily.quests.map((quest) => (
                              <p key={quest.code}>{quest.name} · {quest.progress}/{quest.target}</p>
                            ))}
                          </article>
                        )}
                        <PhoneEventsCard onChanged={onEventsChanged} />
                      </>
                    ) : screen === PHONE_APP.SETTINGS ? (
                      <PhoneSettings wallpaper={wallpaper} onWallpaper={setWallpaper} />
                    ) : screen === PHONE_APP.CRAB ? (
                      apps[screen](() => {
                        setMapMode("all");
                        setJobsOnly(false);
                        setPickingRide(true);
                      })
                    ) : (
                      apps[screen]
                    )}
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="ph-page">
                  <div className={styles.widget}>
                    <small>Xóm Vườn</small>
                    <strong className="num">{clock.text}</strong>
                    <small>{clock.night ? "Trời tối" : "Ban ngày"}</small>
                    <span className="ph-wic">{clock.night ? <Icon.moon /> : <Icon.sun />}</span>
                  </div>
                  <div className="ph-grid">
                    {HOME_APPS.filter((app) => app.id !== PHONE_APP.CRAB && app.id !== PHONE_APP.FARM).map((app) => (
                      <PhoneAppButton
                        key={app.id}
                        app={app}
                        onOpen={setCurrentApp}
                        badge={badgeLabel(badges?.[app.id])}
                      />
                    ))}
                  </div>
                </div>
                <div className="ph-launcher-footer">
                <span className="ph-page-dot" aria-hidden />
                <div className="ph-dock">
                  <PhoneAppButton app={MAP_APP} onOpen={setCurrentApp} badge={badgeLabel(badges?.[MAP_APP.id])} dock />
                  {DOCK_APPS.map((id) => (
                    <PhoneAppButton
                      key={id}
                      app={HOME_APPS.find((app) => app.id === id)!}
                      onOpen={setCurrentApp}
                      locked={id === PHONE_APP.CRAB && crabLocked}
                      badge={id === PHONE_APP.CRAB && crabBadge ? "có đơn mới" : badgeLabel(badges?.[id])}
                      dock
                    />
                  ))}
                  <a
                    className="ph-app dock"
                    href="/gop-y"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span className="ph-tile ph-t-gold"><Icon.tip /></span>
                    <strong>Góp ý <span aria-hidden>↗</span></strong>
                  </a>
                </div>
                </div>
              </>
            )}
            <div className="ph-gesture">
              <button
                type="button"
                onClick={screen ? back : onClose}
                aria-label={screen ? (pickingRide ? "Quay về Crab" : "Quay về màn hình chính") : "Đóng từ thanh dưới"}
              />
            </div>
          </div>
      </section>
    </div>
  );
}

interface PhoneAppButtonProps {
  app: AppSpec;
  onOpen: (id: PhoneApp) => void;
  badge?: string;
  locked?: boolean;
  dock?: boolean;
}

function badgeLabel(count = 0) {
  return count > 0 ? "có thông báo mới" : undefined;
}

function PhoneAppButton({ app, onOpen, badge, locked, dock }: PhoneAppButtonProps) {
  return (
    <button
      type="button"
      className={dock ? "ph-app dock" : "ph-app"}
      aria-label={locked ? `${app.label}, chưa đăng ký nghề` : badge ? `${app.label}, ${badge}` : app.label}
      onClick={() => onOpen(app.id)}
    >
      <span className={`ph-tile ${app.tone}`}>
        <app.icon />
        {locked ? <span className="ph-lock" aria-hidden><VehIcon.lock /></span> : badge && <b className="ph-badge" aria-hidden />}
      </span>
      <strong>{app.label}</strong>
    </button>
  );
}
