"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { RIDE_DESTINATION, type RideDestination, type WorldWeather } from "@avoria/contracts";
import {
  CITY_MAP_POIS,
  WEATHER,
  WEATHER_NAMES,
  CITY_NAVIGATION_POIS,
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
import { Icon, VehIcon, WeatherIcon } from "./icons";
import { BellIcon } from "./svgIcons";
import { useEscape } from "../hooks/use-escape";
import { CareerPhone } from "./play/CareerPhone";
import { useJobPins } from "../hooks/use-job-pins";
import { formatWalkBikeEta } from "../lib/city-navigation";
import { useCityPin } from "../lib/city-pin";
import { jobPinStatus } from "../lib/city-discovery";
import { matchesMapFilter } from "./city-map-view";
import { PhoneEventsCard } from "./PhoneEventsCard";
import { DiscoveryBook } from "./play/DiscoveryBook";
import { PhoneFeedback } from "./play/PhoneFeedback";
import {
  DEFAULT_WALLPAPER,
  PHONE_WALLPAPERS,
  PhoneSettings,
  isWallpaperUnlocked,
  needsOwnedTitles,
  useOwnedTitles,
  usePhoneWallpaper,
  wallpaperUrl,
} from "./play/PhoneSettings";
import styles from "./PhonePanel.module.css";
import type { DailyQuestResponse } from "./QuestPanel";

export const PHONE_APP = {
  CAREERS: "careers",
  TODAY: "today",
  CRAB: "crab",
  EVENTS: "events",
  DISCOVERY: "discovery",
  FARM: "home",
  GARAGE: "garage",
  GUILD: "guild",
  WALLET: "wallet",
  MAP: "map",
  SETTINGS: "settings",
  BAG: "bag",
  QUESTS: "quests",
  FRIENDS: "friends",
  CHAT: "chat",
  KITCHEN: "kitchen",
  MARKET: "market",
  FEEDBACK: "feedback",
  ORDERS: "orders",
  GIFTS: "gifts",
  SHOP: "shop",
  SELL: "sell",
  MAIL: "mail",
  NOTIFICATIONS: "notifications",
} as const;
export type PhoneApp = (typeof PHONE_APP)[keyof typeof PHONE_APP];

interface AppSpec {
  id: PhoneApp;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
  label: string;
  brand: string;
  tagline?: string;
}

const HOME_APPS: AppSpec[] = [
  { id: PHONE_APP.CAREERS, icon: Icon.orders, tone: "ph-t-teal", label: "Việc làm", brand: "Việc làm" },
  { id: PHONE_APP.TODAY, icon: Icon.clock, tone: "ph-t-teal", label: "Hôm nay", brand: "Hôm nay làm gì?" },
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
    id: PHONE_APP.DISCOVERY,
    icon: Icon.place,
    tone: "ph-t-teal",
    label: "Khám phá",
    brand: "Sổ khám phá",
    tagline: "Dấu Hà Nội và món ăn",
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
  { id: PHONE_APP.SETTINGS, icon: Icon.settings, tone: styles.gray ?? "", label: "Cài đặt", brand: "Cài đặt", tagline: "Riêng tư và hình nền" },
  { id: PHONE_APP.FEEDBACK, icon: Icon.tip, tone: "ph-t-gold", label: "Góp ý", brand: "Góp ý", tagline: "Báo lỗi, đề xuất và lộ trình" },
];
const MAP_APP: AppSpec = {
  id: PHONE_APP.MAP,
  icon: Icon.map,
  tone: "ph-t-teal",
  label: "Bản Đồ",
  brand: "Avoria Maps",
  tagline: "Tìm đường quanh phố",
};
const DOCK_APPS: PhoneApp[] = [PHONE_APP.CRAB, PHONE_APP.MAP, PHONE_APP.FRIENDS, PHONE_APP.MAIL];
const MINUTE_MS = 60_000;
const APP_ORDER_KEY = "avoria.phone.appOrder";
const SCROLL_INDICATOR_IDLE_MS = 700;

const HUD_APPS = [
  { id: PHONE_APP.BAG, icon: Icon.bag, tone: "ph-t-gold", label: "Túi", brand: "Túi đồ" },
  { id: PHONE_APP.QUESTS, icon: Icon.quests, tone: "ph-t-purple", label: "Nhiệm vụ", brand: "Nhiệm vụ" },
  { id: PHONE_APP.FRIENDS, icon: Icon.friends, tone: "ph-t-teal", label: "Bạn bè", brand: "Bạn bè" },
  { id: PHONE_APP.CHAT, icon: Icon.chat, tone: "ph-t-green", label: "Chat", brand: "Chat khu vực" },
  { id: PHONE_APP.KITCHEN, icon: Icon.kitchen, tone: "ph-t-rose", label: "Bếp", brand: "Bếp nấu" },
  { id: PHONE_APP.MARKET, icon: Icon.market, tone: "ph-t-teal", label: "Chợ trời", brand: "Chợ trời" },
  { id: PHONE_APP.ORDERS, icon: Icon.orders, tone: "ph-t-blue", label: "Đơn hàng", brand: "Đơn hàng" },
  { id: PHONE_APP.GIFTS, icon: Icon.gifts, tone: "ph-t-rose", label: "Quà", brand: "Quà" },
  { id: PHONE_APP.SHOP, icon: Icon.shop, tone: "ph-t-gold", label: "Cửa hàng", brand: "Cửa hàng Chú Sáu" },
  { id: PHONE_APP.SELL, icon: Icon.coin, tone: "ph-t-green", label: "Thu mua", brand: "Sạp Anh Tín" },
  { id: PHONE_APP.MAIL, icon: Icon.mail, tone: "ph-t-blue", label: "Hộp thư", brand: "Hộp thư" },
  { id: PHONE_APP.NOTIFICATIONS, icon: BellIcon, tone: "ph-t-purple", label: "Thông báo", brand: "Thông báo" },
] satisfies AppSpec[];

export type HudPhoneApp = (typeof HUD_APPS)[number]["id"];

export function isHudPhoneApp(id?: string): id is HudPhoneApp {
  return HUD_APPS.some((app) => app.id === id);
}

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
  weather?: WorldWeather;
  delivery?: string;
  serverOffset?: number;
  initialApp?: PhoneApp;
  onClose: () => void;
  crabBadge?: boolean;
  crabLocked?: boolean;
  badges?: Partial<Record<PhoneApp, number>>;
  suspended?: boolean;
  hudApps?: Partial<Record<HudPhoneApp, React.ReactNode>>;
  onAppOpen?: (id: PhoneApp) => void;
  guidedApp?: PhoneApp;
  bridge: GameBridge;
  inCity: boolean;
  level: number;
  initialPos?: PhonePosition;
  targetCode: string | null;
  onTargetCodeChange: (code: string | null) => void;
  onLeaveGarden?: () => void;
  onNotice: (msg: string) => void;
  onRideDestination?: (destination: RideDestination) => void;
  onEventsChanged?: () => void;
  daily: DailyQuestResponse | null;
  apps: Record<
    Exclude<PhoneApp, HudPhoneApp | typeof PHONE_APP.CRAB | typeof PHONE_APP.MAP | typeof PHONE_APP.EVENTS | typeof PHONE_APP.CAREERS | typeof PHONE_APP.DISCOVERY | typeof PHONE_APP.SETTINGS | typeof PHONE_APP.FEEDBACK>,
    React.ReactNode
  > & {
    [PHONE_APP.CRAB]: (onPickMap: () => void) => React.ReactNode;
  };
}

export function PhonePanel({
  weather,
  delivery,
  serverOffset = 0,
  initialApp,
  onClose,
  crabBadge,
  crabLocked,
  badges,
  suspended = false,
  hudApps,
  onAppOpen,
  guidedApp,
  bridge,
  inCity,
  level,
  initialPos = SPAWN_POINT,
  targetCode,
  onTargetCodeChange,
  onLeaveGarden,
  onNotice,
  onRideDestination,
  onEventsChanged,
  daily,
  apps,
}: PhonePanelProps) {
  const [currentApp, setCurrentApp] = useState<PhoneApp | null>(initialApp ?? null);
  const [expanded, setExpanded] = useState(false);
  const [pickingRide, setPickingRide] = useState(false);
  const hasCurrentApp = currentApp && (!isHudPhoneApp(currentApp) || hudApps?.[currentApp] != null);
  const screen = pickingRide ? PHONE_APP.MAP : hasCurrentApp ? currentApp : null;
  const mapRef = useRef<HTMLDivElement>(null);
  const scrollIndicatorTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [mapAspect, setMapAspect] = useState(260 / 185);
  const [wallpaper, setWallpaper] = usePhoneWallpaper();
  // Hình nền đã lưu mà không còn đủ điều kiện (đổi tài khoản trên cùng máy) thì về mặc định.
  const savedWallpaper = PHONE_WALLPAPERS.find(({ id }) => id === wallpaper) ?? PHONE_WALLPAPERS[0];
  const ownedTitles = useOwnedTitles(screen === PHONE_APP.SETTINGS || needsOwnedTitles(savedWallpaper));
  const shownWallpaper = isWallpaperUnlocked(savedWallpaper, { level, titles: ownedTitles }) ? wallpaper : DEFAULT_WALLPAPER;
  const [order, setOrder] = useState<string[]>([]);
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(APP_ORDER_KEY) ?? "[]");
      if (Array.isArray(saved) && saved.every((id) => typeof id === "string")) setOrder(saved);
    } catch {}
  }, []);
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

  useEscape(pickingRide ? () => setPickingRide(false) : onClose, !suspended);
  const clock = getVnClock();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (screen) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), MINUTE_MS);
    return () => window.clearInterval(timer);
  }, [screen]);
  const code = weather?.weather.code;
  const ForecastIcon = code ? WeatherIcon[code] : clock.night ? Icon.moon : Icon.sun;
  const minutes = weather && Math.ceil((Date.parse(weather.weather.endsAt) - now - serverOffset) / MINUTE_MS);
  const quest = daily?.daily.quests.filter((q) => !q.claimed)
    .sort((a, b) => b.progress / b.target - a.progress / a.target)[0];

  function showScrollIndicator(event: React.UIEvent<HTMLDivElement>) {
    const screenElement = event.currentTarget;
    screenElement.dataset.scrolling = "";
    clearTimeout(scrollIndicatorTimer.current);
    scrollIndicatorTimer.current = setTimeout(() => {
      delete screenElement.dataset.scrolling;
    }, SCROLL_INDICATOR_IDLE_MS);
  }

  useEffect(() => () => clearTimeout(scrollIndicatorTimer.current), []);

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
      (pickingRide ? CITY_MAP_POIS : CITY_NAVIGATION_POIS).filter((poi) =>
        matchesMapFilter(
          poi.code,
          screen === PHONE_APP.MAP && jobsOnly ? "jobs" : "all",
        ),
      ).sort((a, b) => distance(pos, a.at) - distance(pos, b.at)),
    [pos, jobsOnly, screen, pickingRide],
  );
  const target = targetCode
    ? (CITY_NAVIGATION_POIS.find((p) => p.code === targetCode) ?? null)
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
  const hudAppsToShow = HUD_APPS.filter(({ id }) => hudApps?.[id] != null);
  const appContent = { ...apps, ...hudApps };
  const app: AppSpec | undefined = screen === PHONE_APP.MAP ? MAP_APP : HOME_APPS.find(({ id }) => id === screen)
    ?? hudAppsToShow.find(({ id }) => id === screen);
  const gridApps = [...hudAppsToShow, ...HOME_APPS].filter((app) => !DOCK_APPS.includes(app.id));
  const canReorder = gridApps.length + DOCK_APPS.length >= 15;
  if (canReorder && order.length) {
    const rank = (id: PhoneApp) => order.includes(id) ? order.indexOf(id) : order.length;
    gridApps.sort((a, b) => rank(a.id) - rank(b.id));
  }
  function moveApp(from: number, to: number) {
    const next = gridApps.map(({ id }) => id);
    next.splice(to, 0, ...next.splice(from, 1));
    setOrder(next);
    try {
      localStorage.setItem(APP_ORDER_KEY, JSON.stringify(next));
    } catch {
      onNotice("Chỉ lưu thứ tự ứng dụng trong lần mở này.");
    }
  }
  const openApp = (id: PhoneApp) => {
    onAppOpen?.(id);
    setCurrentApp(id);
  };

  return (
    <div className="gpn-overlay ph-overlay" inert={suspended}>
      <section
        className={`ph-frame${expanded ? " ph-expanded" : ""}${hudAppsToShow.length ? ` ${styles.hudFrame}` : ""}`}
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
            onScrollCapture={showScrollIndicator}
            style={{ "--ph-wall": `url(${wallpaperUrl(shownWallpaper)})` } as React.CSSProperties}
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
                        pois={pickingRide ? CITY_MAP_POIS : CITY_NAVIGATION_POIS}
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
                        <PhoneEventsCard rainbowEndsAt={weather?.rainbowEndsAt} onChanged={onEventsChanged} />
                      </>
                    ) : screen === PHONE_APP.CAREERS ? (
                      <CareerPhone level={level} daily={daily} inCity={inCity} navigate={(code) => {
                        if (!inCity && !onLeaveGarden) return onNotice("Ra ngoài phố để bật chỉ đường.");
                        onTargetCodeChange(code);
                        onClose();
                        if (!inCity) onLeaveGarden?.();
                      }} />
                    ) : screen === PHONE_APP.DISCOVERY ? (
                      <DiscoveryBook onNavigate={(code) => {
                        navigate(code);
                        if (inCity) onClose();
                      }} />
                    ) : screen === PHONE_APP.SETTINGS ? (
                      <PhoneSettings wallpaper={shownWallpaper} onWallpaper={setWallpaper} level={level} titles={ownedTitles}
                        apps={canReorder ? gridApps : []} onMove={moveApp} />
                    ) : screen === PHONE_APP.FEEDBACK ? (
                      <PhoneFeedback />
                    ) : screen === PHONE_APP.CRAB ? (
                      apps[screen](() => {
                        setMapMode("all");
                        setJobsOnly(false);
                        setPickingRide(true);
                      })
                    ) : (
                      appContent[screen]
                    )}
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className={hudAppsToShow.length ? `ph-page ${styles.hudLauncher}` : "ph-page"}>
                  <div className={styles.widgets}>
                    <button type="button" className={styles.widget} onClick={() => openApp(PHONE_APP.FARM)}>
                      <ForecastIcon />
                      <strong className={styles.time}>{code ? WEATHER_NAMES[code] : clock.text}</strong>
                      <small>{!weather ? "Xóm Vườn" : minutes && minutes > 0 ? `Còn ${minutes} phút` : "Đang cập nhật"}</small>
                      <span>{!weather ? (clock.night ? "Trời tối" : "Ban ngày") :
                        code === WEATHER.HEATWAVE ? "Đất khô nhanh, nhớ tưới" :
                        code === WEATHER.RAINY ? "Mưa tự tưới đất khô" : "Xem vườn"}</span>
                    </button>
                    <button type="button" className={styles.widget} onClick={() => openApp(delivery ? PHONE_APP.CRAB : PHONE_APP.TODAY)}>
                      {delivery ? <Icon.crab /> : quest && quest.target > 0 ? (
                        <svg viewBox="0 0 36 36" fill="none" strokeWidth="4" aria-hidden="true">
                          <circle cx="18" cy="18" r="15" stroke="#ffffff55" />
                          <circle cx="18" cy="18" r="15" stroke="#92ffcb" strokeLinecap="round"
                            transform="rotate(-90 18 18)" pathLength="1"
                            strokeDasharray={`${Math.min(1, Math.max(0, quest.progress / quest.target))} 1`} />
                        </svg>
                      ) : <Icon.quests />}
                      <strong>{delivery ?? quest?.name ?? "Hôm nay"}</strong>
                      <span>{delivery ? "Crab · Xem đơn" : quest ? (quest.claimable ? "Nhận thưởng" : `${quest.progress}/${quest.target}`) : "Xem việc cần làm"}</span>
                    </button>
                  </div>
                  <div className="ph-grid">
                    {gridApps.map((app) => (
                      <PhoneAppButton
                        key={app.id}
                        app={app}
                        onOpen={openApp}
                        badge={badgeLabel(badges?.[app.id])}
                        guided={guidedApp === app.id}
                      />
                    ))}
                  </div>
                </div>
                <div className="ph-launcher-footer">
                <span className="ph-page-dot" aria-hidden />
                <div className="ph-dock">
                  {DOCK_APPS.map((id) => (
                    <PhoneAppButton key={id} dock guided={guidedApp === id}
                      app={id === PHONE_APP.MAP ? MAP_APP : HOME_APPS.find((app) => app.id === id) ?? HUD_APPS.find((app) => app.id === id)!}
                      onOpen={openApp} locked={id === PHONE_APP.CRAB && crabLocked}
                      badge={id === PHONE_APP.CRAB && crabBadge ? "có đơn mới" : badgeLabel(badges?.[id])} />
                  ))}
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
  guided?: boolean;
}

function badgeLabel(count = 0) {
  return count > 0 ? "có thông báo mới" : undefined;
}

function PhoneAppButton({ app, onOpen, badge, locked, dock, guided }: PhoneAppButtonProps) {
  return (
    <button
      type="button"
      className={dock ? "ph-app dock" : "ph-app"}
      aria-label={locked ? `${app.label}, chưa đăng ký nghề` : badge ? `${app.label}, ${badge}` : app.label}
      onClick={() => onOpen(app.id)}
    >
      <span className={`ph-tile ${app.tone}${guided ? ` ${styles.guided}` : ""}`}>
        <app.icon />
        {locked ? <span className="ph-lock" aria-hidden><VehIcon.lock /></span> : badge && <b className="ph-badge" aria-hidden />}
      </span>
      <strong>{app.label}</strong>
    </button>
  );
}
