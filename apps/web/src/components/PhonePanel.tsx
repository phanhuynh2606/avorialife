"use client";

import React, { useEffect, useMemo, useState } from "react";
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
  /** Tên hiển thị trên thanh tiêu đề và màn chào, như tên app thật. */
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
    tagline: "Lễ hội và quà theo mùa",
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
  { id: PHONE_APP.WALLET, icon: Icon.coin, tone: "ph-t-gold", label: "Ví", brand: "Ví Xóm Vườn", tagline: "Số dư và sao kê" },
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
  onExpandMap: () => void;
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
  onEventsChanged?: () => void;
  daily: DailyQuestResponse | null;
  apps: Record<
    Exclude<PhoneApp, typeof PHONE_APP.MAP | typeof PHONE_APP.EVENTS | typeof PHONE_APP.SETTINGS>,
    React.ReactNode
  >;
}

export function PhonePanel({
  initialApp,
  onClose,
  onExpandMap,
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
  onEventsChanged,
  daily,
  apps,
}: PhonePanelProps) {
  const [screen, setScreen] = useState<PhoneApp | null>(initialApp ?? null);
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

  useEscape(onClose);
  const clock = getVnClock();

  useEffect(() => {
    return bridge.onEvent((ev) => {
      if (ev.type === "cityMove") {
        setPos({ x: ev.x, y: ev.y, heading: ev.heading, riding: !!ev.riding });
      }
    });
  }, [bridge]);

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
  const app = screen === PHONE_APP.MAP ? MAP_APP : HOME_APPS.find((spec) => spec.id === screen);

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
          <div
            className={screen ? `ph-screen ph-screen-app${screen === PHONE_APP.SETTINGS ? ` ${styles.settings}` : ""}` : `ph-screen ${styles.wall}`}
            data-app={screen ?? undefined}
            style={screen ? undefined : { "--ph-wall": `url(${wallpaperUrl(wallpaper)})` } as React.CSSProperties}
          >
            {app && (
              // Màn chào ngắn như app thật; lớp phủ CSS tự mờ đi, không chặn thao tác.
              <div className="ph-splash" key={app.id} aria-hidden>
                <span className={`ph-tile ${app.tone}`}><app.icon /></span>
                <strong>{app.brand}</strong>
              </div>
            )}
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
                className={
                  screen === PHONE_APP.MAP ? "ph-map-app" : "ph-inline-app"
                }
              >
                <header className="ph-map-head">
                  <button
                    type="button"
                    className="ph-map-back"
                    onClick={() => setScreen(null)}
                    aria-label="Về màn hình chính"
                  >
                    ‹
                  </button>
                  <h2>
                    {app && <span className={`ph-head-ic ${app.tone}`} aria-hidden><app.icon /></span>}
                    <span>
                      {app?.brand}
                      <small>{app?.tagline}</small>
                    </span>
                  </h2>
                  {screen === PHONE_APP.MAP && (
                    <button
                      type="button"
                      className="ph-map-exp"
                      onClick={onExpandMap}
                    >
                      Phóng to
                    </button>
                  )}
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
                    <div className="ph-map-view">
                      <CityMap2D
                        center={
                          mapMode === "near" &&
                          !selectedCode &&
                          !pinned &&
                          !jobsOnly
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
                          {formatDistance(selectedDist)} (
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
                      <PhoneEventsCard onChanged={onEventsChanged} />
                    ) : screen === PHONE_APP.SETTINGS ? (
                      <PhoneSettings wallpaper={wallpaper} onWallpaper={setWallpaper} />
                    ) : (
                      apps[screen]
                    )}
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="ph-page">
                  <div className="ph-widgets">
                    <div className="ph-wcard">
                      <span className={`ph-wic${clock.night ? " night" : ""}`}>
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
                    {HOME_APPS.map((app) => (
                      <PhoneAppButton
                        key={app.id}
                        app={app}
                        onOpen={setScreen}
                        locked={app.id === PHONE_APP.CRAB && crabLocked}
                        badge={app.id === PHONE_APP.CRAB && crabBadge ? "có đơn mới" : badgeLabel(badges?.[app.id])}
                      />
                    ))}
                  </div>
                </div>
                <div className="ph-dock">
                  <PhoneAppButton app={MAP_APP} onOpen={setScreen} badge={badgeLabel(badges?.[MAP_APP.id])} dock />
                  <a
                    className="ph-pill-nav"
                    href="/gop-y"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Góp ý <span aria-hidden>↗</span>
                  </a>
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
