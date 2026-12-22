"use client";

// HUD trang chơi kiểu web game: trái trên tài nguyên + hồ sơ, phải trên đồng hồ/hộp thư/cài đặt + nhiệm vụ/quà,
// cột phải giữa các tính năng chính, trên giữa dải mẹo, trái dưới chat. HUD chỉ đọc số từ API và gửi lệnh qua bridge.
import { streetHandle } from "./hud-drag";
import React, { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { PhotoMode } from "./play/PhotoMode";
import { GiCycle, GiHouse } from "./icons";
import { WeatherWidget } from "./play/WeatherWidget";
import type { WorldWeather } from "@avoria/contracts";
import {
  fromHanoiWorld,
  hanoiRoadNameAt,
  type Point,
} from "@avoria/game-config";
import type { GameBridge } from "@avoria/game-client";
import { Icon, type IconName } from "./icons";
import { BellIcon, CloseIcon, PlusIcon } from "./svgIcons";
import { loadSettings, playbackSettings, saveSettings, useSetting, type PlayerSettings } from "../lib/settings";
import { HudChat, type HudChatProps } from "./play/HudChat";
import { MobileWalkControls } from "./play/MobileWalkControls";
import { MobileContextAction } from "./play/MobileContextAction";
import { NewsPopup } from "./settings/NewsPopup";
import { LATEST_NEWS } from "../lib/whats-new";
import { useCompactHud } from "../hooks/use-compact-hud";
import { drivingPreferences } from "@avoria/game-client/drive-input";
import { SupportPanel } from "./support/SupportPanel";
import { GameSettings } from "./settings/GameSettings";
import mapHud from "./city-map-hud.module.css";

const LOW_ENERGY = 20;

export type Profile = {
  id?: string;
  /** ID công khai tự sinh lúc đăng ký, bạn bè dùng để tìm và thăm vườn */
  username: string;
  displayName: string;
  activeTitleName?: string | null;
  drivingLicenses?: string[];
  level: number;
  currentXp: string;
  xpToNextLevel: number;
  energy: number;
  maxEnergy: number;
  /** No bụng / Tâm trạng 0–100; null khi chưa tới cấp mở (28.6 mục 9b) */
  hunger?: number | null;
  mood?: number | null;
  hungry?: boolean;
  happy?: boolean;
  clean?: number | null;
  dirty?: boolean;
  sad?: boolean;
  gold: string;
  gems: number;
  tickets?: number;
  unlockedEmotes?: string[];
};


const fmt = (n: number) => n.toLocaleString("vi-VN");
// Giờ Việt Nam (UTC+7) dạng số thực, khớp đồng hồ ánh sáng của cảnh (ngày/đêm theo giờ thật, không có nút bật tắt)
const vnHour = () => (Date.now() / 3_600_000 + 7) % 24;
const hhmm = (h: number) =>
  `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.floor((h % 1) * 60)).padStart(2, "0")}`;
const isNight = (h: number) => h < 5.5 || h >= 18.5;

// Mẹo chơi chạy ở dải trên giữa (lấy theo Cẩm Nang, trang 27)
const TIPS = [
  "Gieo xong đất ẩm sẵn, chỉ cần tưới khi đất khô lại giữa chừng.",
  "Cây chín quá 24 giờ không thu sẽ héo, nhớ ghé vườn mỗi ngày.",
  "Mang nông sản ra sạp Anh Tín để đổi lấy Xu.",
  "Từ Cấp 5 dùng nút Làm nhanh để thu, chăm, gieo cả vườn.",
  "Phân bón rút ngắn thời gian còn lại của cây, mua ở tiệm Chú Sáu.",
  "Trời tối theo giờ thật Việt Nam, đèn đường tự bật lúc chiều tối.",
];

const corner: React.CSSProperties = {
  position: "absolute",
  pointerEvents: "auto",
};

/** Nút tròn có icon + nhãn + chấm số (cột tính năng). */
function RoundBtn({
  icon,
  label,
  badge,
  badgeDot,
  big,
  guide,
  onGuided,
  onClick,
}: {
  icon: IconName;
  label: string;
  badge?: number | string;
  badgeDot?: boolean;
  big?: boolean;
  /** Nút đang được chỉ dẫn (trùng icon thì nhấp nháy) */
  guide?: IconName;
  onGuided?: () => void;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`hb${big ? " big" : ""}${guide === icon ? " guide" : ""}`}
      onClick={() => { if (guide === icon) onGuided?.(); onClick(); }}
      aria-label={badgeDot ? `${label}, có thông báo mới` : label}
    >
      <span className="hb-ic">{React.createElement(Icon[icon])}</span>
      {badge ? <b className="hb-badge">{badge}</b> : null}
      {badgeDot && <b className="hb-badge hb-badge-dot" aria-hidden />}
      <small>{label}</small>
    </button>
  );
}

export function Hud({
  profile,
  weather,
  bridge,
  onInventory,
  onLogout,
  onPasswordChanged,
  onProfileChanged,
  onShop,
  onSell,
  onQuests,
  onGifts,
  onFriends,
  onOrders,
  onMail,
  onNotifications,
  onKitchen,
  onMarket,
  onPhone,
  phoneBadge,
  mobilePhoneBadge,
  guidedPhoneApp,
  renderPhone,
  trackedQuest,
  onMobileQuests,
  questBadge,
  giftBadge,
  friendBadge,
  orderBadge,
  mailBadge,
  notificationBadge,
  newsReady = false,
  tutorialFinished = false,
  hideTips,
  locationName = "Vườn nhà",
  farmPhoto,
  outdoorPosition,
  visiting,
  onGoHome,
  chat,
  pinned,
  guide,
  onGuided,
}: {
  profile: Profile;
  weather?: WorldWeather;
  bridge: GameBridge;
  onInventory: () => void;
  onLogout: () => void;
  onPasswordChanged?: () => void;
  onProfileChanged?: () => void;
  /** Cửa hàng Chú Sáu */
  onShop: () => void;
  /** Nút + cạnh Xu: sạp Anh Tín bán nông sản lấy Xu */
  onSell: () => void;
  onQuests?: () => void;
  onGifts?: () => void;
  onFriends?: () => void;
  onOrders?: () => void;
  onMail?: () => void;
  onNotifications?: () => void;
  onKitchen?: () => void;
  phoneBadge?: boolean;
  mobilePhoneBadge?: boolean;
  guidedPhoneApp?: boolean;
  renderPhone?: (chatApp: React.ReactNode, chatBadge: boolean) => React.ReactNode;
  trackedQuest?: string;
  onMobileQuests?: () => void;
  /** Dòng nhiệm vụ ghim dưới avatar (cốt truyện đang theo) */
  pinned?: React.ReactNode;
  /** Nút HUD cần bấm cho nhiệm vụ đang theo */
  guide?: IconName;
  /** Người chơi đã bấm nút đang được chỉ dẫn */
  onGuided?: () => void;
  onMarket?: () => void;
  onPhone?: () => void;
  questBadge?: number;
  giftBadge?: number;
  friendBadge?: number;
  orderBadge?: number;
  mailBadge?: number;
  notificationBadge?: number;
  newsReady?: boolean;
  tutorialFinished?: boolean;
  hideTips?: boolean;
  locationName?: string;
  farmPhoto?: boolean;
  outdoorPosition?: Point;
  visiting?: { username: string; displayName: string; level: number } | null;
  onGoHome?: () => void;
  chat?: HudChatProps;
}) {
  const [settings, setSettings] = useState(false);
  const [reporting, setReporting] = useState(false);
  useEffect(() => {
    function report(event: KeyboardEvent) {
      if (event.code !== "KeyL" || event.repeat || event.isComposing || event.defaultPrevented ||
          event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
          document.querySelector('[aria-modal="true"]') ||
          (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]")) ||
          Object.values(drivingPreferences().keys).includes(event.code)) return;
      setReporting(true);
    }
    window.addEventListener("keydown", report);
    return () => window.removeEventListener("keydown", report);
  }, []);
  const [prefs, setPrefs] = useState<PlayerSettings>(loadSettings);
  const radioChannel = useSetting("radioChannel");
  const setPref = useCallback((patch: Partial<PlayerSettings>) =>
    setPrefs((p) => ({ ...p, ...patch })), []);
  useEffect(() => saveSettings({ ...prefs, radioChannel }), [prefs, radioChannel]);
  const { limitFps, envEffects, reduceMotion } = playbackSettings(prefs);
  const [clock, setClock] = useState(vnHour);
  const [colorGrading, setColorGrading] = useState(false);
  const [renderer, setRenderer] = useState("…");
  // Cảnh 3D báo renderer = đã nghe lệnh: gửi lại cài đặt đã lưu (gửi sớm hơn sẽ bị rơi)
  useEffect(() => {
    if (renderer === "…") return;
    bridge.send({ type: "setColorPreset", preset: prefs.colorPreset });
    bridge.send({ type: "setQuality", quality: prefs.quality });
    bridge.send({ type: "setFpsLimit", limit: limitFps });
    bridge.send({ type: "setEnvironmentEffects", enabled: envEffects });
    bridge.send({ type: "setCamera", speed: prefs.camSpeed, invertY: prefs.invertY, fovDeg: prefs.fovDeg, walkView: prefs.walkView });
    bridge.send({ type: "setPetNames", show: prefs.petNames });
    bridge.send({ type: "setCropLabels", show: prefs.cropLabels });
  }, [bridge, renderer, prefs.colorPreset, prefs.quality, limitFps, envEffects, prefs.camSpeed, prefs.invertY, prefs.fovDeg, prefs.walkView, prefs.petNames, prefs.cropLabels]);
  useEffect(() => {
    document.documentElement.classList.toggle("reduce-motion", reduceMotion);
  }, [reduceMotion]);
  const [fps, setFps] = useState(0);
  const [streetName, setStreetName] = useState<string>();
  const outdoorX = outdoorPosition?.x;
  const outdoorY = outdoorPosition?.y;
  useEffect(() => {
    if (outdoorX === undefined || outdoorY === undefined) return;
    const at = (x: number, y: number) => hanoiRoadNameAt(fromHanoiWorld({ x, y }));
    setStreetName(at(outdoorX, outdoorY));
    return bridge.onEvent((ev) => {
      if (ev.type === "cityMove") setStreetName(at(ev.x, ev.y));
    });
  }, [bridge, outdoorX, outdoorY]);
  const [tip, setTip] = useState(0);
  const [tipOn, setTipOn] = useState(true);
  const compact = useCompactHud();
  const [hudExpanded, setHudExpanded] = useState(false);
  const [riding, setRiding] = useState(false);
  const [chatExpanded, setChatExpanded] = useState<boolean>();
  const outdoorRiding = !!outdoorPosition && riding;
  const chatOpen = !compact && (chatExpanded ?? true);
  const [seenChatId, setSeenChatId] = useState<string>();
  const incomingChatId = chat?.active ? chat.incomingId : undefined;
  const showChatDot = prefs.chatDot && !chatOpen && !!incomingChatId && incomingChatId !== seenChatId;
  useEffect(() => {
    if (chatOpen || !incomingChatId) setSeenChatId(incomingChatId);
  }, [chatOpen, incomingChatId]);
  const lowEnergy = profile.energy < LOW_ENERGY;
  const xpPct = Math.min(
    100,
    (Number(profile.currentXp) / Math.max(1, profile.xpToNextLevel)) * 100,
  );

  useEffect(
    () =>
      bridge.onEvent((ev) => {
        if (ev.type === "ready")
          setRenderer(ev.gpu ? `${ev.backend} · ${ev.gpu}` : ev.backend);
        if (ev.type === "colorGrading") setColorGrading(ev.available);
        if (ev.type === "fps") setFps(ev.fps);
        if (ev.type === "cityMove") setRiding(!!ev.riding);
        if (ev.type === "walkViewChanged") setPref({ walkView: ev.walkView });
      }),
    [bridge, setPref],
  );
  useEffect(() => {
    const id = setInterval(() => setClock(vnHour()), 20_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--ui-scale", String(prefs.fontScale));
    if (prefs.highContrast) root.setAttribute("data-hc", "true");
    else root.removeAttribute("data-hc");
  }, [prefs.fontScale, prefs.highContrast]);
  useEffect(() => {
    if (!tipOn) return;
    const id = setInterval(() => setTip((t) => (t + 1) % TIPS.length), 9000);
    return () => clearInterval(id);
  }, [tipOn]);

  return (
    <div
      className={outdoorPosition ? "hd2 hd2-outdoors" : "hd2"}
      data-hud-expanded={hudExpanded && !outdoorRiding ? "" : undefined}
      data-hud-riding={outdoorRiding ? "" : undefined}
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
    >
      {!settings && <MobileWalkControls bridge={bridge} prefs={prefs} outdoors={!!outdoorPosition} />}
      {!settings && <MobileContextAction bridge={bridge} touchMode={prefs.touchControls} onEmote={chat?.onEmote} />}
      {prefs.showFps && (
        <div className="hd2-fps num" aria-live="off">
          {fps} FPS
        </div>
      )}
      {/* Trái trên: hàng tài nguyên, dưới là avatar + cấp + XP + địa điểm */}
      <section className="hd2-left">
        <div className="hd2-mobile-profile">
          <b className="num">Cấp {profile.level}</b>
          <label>
            <span>Thể lực <b className="num">{profile.energy}/{profile.maxEnergy}</b></span>
            <meter min={0} max={profile.maxEnergy} value={profile.energy} low={LOW_ENERGY} />
          </label>
        </div>
        {trackedQuest && onMobileQuests && (
          <button type="button" className="hd2-mobile-quest" title={trackedQuest} onClick={onMobileQuests}>
            <Icon.quests />
            <span>{trackedQuest}</span>
          </button>
        )}
        <div className="hd2-res">
          <span className="pill" data-tip="Xu: tiền mua hạt, đồ. Bấm + để bán nông sản lấy Xu">
            <i className="ic coin">
              <Icon.coin />
            </i>
            <b className="num">{fmt(Number(profile.gold))}</b>
            <button
              type="button"
              className="plus"
              aria-label="Bán nông sản lấy Xu"
              title="Bán nông sản lấy Xu"
              onClick={onSell}
            >
              <PlusIcon />
            </button>
          </span>
          <span className="pill" data-tip="Ngọc: tiền hiếm, dùng cho đồ đặc biệt">
            <i className="ic gem">
              <Icon.gem />
            </i>
            <b className="num">{fmt(profile.gems)}</b>
          </span>
          <span
            className="pill"
            data-tip="Phiếu Giải Trí: nhận từ làm thêm & mini-game PvP (tối đa 30/ngày), đổi quà ở Khu Trò Chơi Anh Phúc"
          >
            <i className="ic" aria-hidden>
              <Image src="/icons/status/ticket.webp" alt="" width={24} height={24} className="hud-img" unoptimized />
            </i>
            <b className="num">{fmt(profile.tickets ?? 0)}</b>
          </span>
          <span className={`pill${lowEnergy ? " low" : ""}`} data-tip="Thể lực: gieo, tưới, gặt đều tốn. Tự hồi theo thời gian, ăn để hồi nhanh">
            <i className="ic energy">
              <Icon.energy />
            </i>
            <b className="num">
              {profile.energy}
              <small>/{profile.maxEnergy}</small>
            </b>
          </span>
          {profile.hunger != null && (
            <span className={`pill${profile.hungry ? " low" : ""}`} data-tip={profile.hungry ? "No bụng: đang đói, Thể lực hồi chậm — ăn gì đi" : "No bụng: làm việc sẽ đói dần, ăn để no"}>
              <i className="ic" aria-hidden>
                <Image src="/icons/status/hunger.webp" alt="" width={24} height={24} className="hud-img" unoptimized />
              </i>
              <b className="num">{profile.hunger}</b>
            </span>
          )}
          {profile.mood != null && (
            <span className={`pill${profile.happy ? " happy" : ""}`} data-tip={profile.happy ? "Tâm trạng vui: được thêm XP" : "Tâm trạng: trà đá, giúp vườn bạn, nấu ăn… để vui lên"}>
              <i className="ic" aria-hidden>
                <Image
                  src={profile.happy ? "/icons/status/mood_happy.webp" : "/icons/status/mood_neutral.webp"}
                  alt=""
                  width={24}
                  height={24}
                  className="hud-img"
                  unoptimized
                />
              </i>
              <b className="num">{profile.mood}</b>
            </span>
          )}
          {profile.clean != null && (
            <span className={`pill${profile.dirty ? " low" : ""}`} data-tip={profile.dirty ? "Sạch sẽ: đang lấm lem, nguồn vui chỉ cộng một nửa — ra giếng góc sân tắm" : "Sạch sẽ: làm việc sẽ lấm lem, ra giếng góc sân tắm"}>
              <i className="ic" aria-hidden>
                <Image src="/icons/status/clean.webp" alt="" width={24} height={24} className="hud-img" unoptimized />
              </i>
              <b className="num">{profile.clean}</b>
            </span>
          )}
        </div>
        <div className="hd2-me" data-tip={`Cấp ${profile.level} · Kinh nghiệm (XP): đủ thanh vàng thì lên cấp, mở thêm tính năng`}>
          <div className="hd2-ava" aria-hidden>
            <Icon.avatar className="hd2-ava-img" />
            <Icon.avatarFrame className="hd2-ava-frame" />
            <b className="hd2-lv num" aria-label={`Cấp ${profile.level}`}>
              {profile.level}
            </b>
          </div>
          <div className="hd2-meta">
            <div
              className="hd2-xp"
              role="meter"
              aria-label="Kinh nghiệm"
              aria-valuenow={Number(profile.currentXp)}
              aria-valuemin={0}
              aria-valuemax={profile.xpToNextLevel}
            >
              <i style={{ width: `${xpPct}%` }} />
              <span className="num">
                <Icon.xp className="hd2-xp-ic" />
                {fmt(Number(profile.currentXp))}/{fmt(profile.xpToNextLevel)}
              </span>
            </div>
            <div className="hd2-loc-row">
              <span className="hd2-loc">
                <Icon.place />{" "}
                {visiting
                  ? `Vườn của ${visiting.displayName}`
                  : [profile.displayName, outdoorPosition ? undefined : locationName].filter(Boolean).join(" · ")}
              </span>
              {visiting && onGoHome && (
                <button
                  type="button"
                  className="hd2-home"
                  onClick={onGoHome}
                  aria-label="Về nhà"
                >
                  <GiHouse aria-hidden /> Về nhà
                </button>
              )}
            </div>
            {outdoorPosition && !visiting && (
              <div className={mapHud.streetStack}>
                <span ref={streetHandle} className={mapHud.street} role="status" aria-label="Đường đang đi">
                  <span className={mapHud.streetLabel} key={streetName}>
                    <Icon.place />
                    <span>{streetName ?? "Hà Nội"}</span>
                  </span>
                </span>
                <div id="shipper-leg" className={mapHud.streetDetail} />
              </div>
            )}
          </div>
        </div>
        {!compact && pinned}
        {/* Thẻ thi bằng, gọi xe portal vào đây để xếp theo cột trái, không đè avatar hay nhiệm vụ. */}
        <div id="city-status" />
      </section>

      {compact && outdoorRiding && <div className="hd2-sys hd2-ride-photo"><PhotoMode bridge={bridge} /></div>}
      <div className="hd2-mobile-tools">
        <span className="hd2-mobile-xu"><Icon.coin /> <b className="num">{fmt(Number(profile.gold))}</b> Xu</span>
        <div className="hd2-mobile-buttons">
          {compact && farmPhoto && <PhotoMode bridge={bridge} />}
          <button type="button" className={!hudExpanded && guide && !guidedPhoneApp ? "hb guide" : undefined} aria-expanded={hudExpanded} aria-label={hudExpanded ? "Thu gọn HUD" : "Mở thêm HUD"} onClick={() => setHudExpanded(!hudExpanded)}>
            {hudExpanded ? <CloseIcon /> : <PlusIcon />}
          </button>
          {onPhone && (
            <button type="button" className={guidedPhoneApp ? "hb guide" : undefined} aria-label={mobilePhoneBadge || showChatDot || phoneBadge ? "Điện thoại, có thông báo mới" : "Điện thoại"} onClick={() => { if (guide === "phone") onGuided?.(); onPhone(); }}>
              <Icon.phone />
              {(mobilePhoneBadge || showChatDot || phoneBadge) && <b className="hb-badge hb-badge-dot" aria-hidden />}
            </button>
          )}
        </div>
      </div>

      {/* Trên giữa: dải mẹo */}
      {tipOn && !hideTips && (
        <div
          className="hd2-tip"
          style={{
            ...corner,
            top: "calc(var(--safe-top) + 42px)",
            left: "50%",
            translate: "-50% 0",
          }}
        >
          <span className="tag">
            <Icon.tip /> Bạn có biết?
          </span>
          <span key={tip} className="txt">
            {TIPS[tip]}
          </span>
          <button
            type="button"
            aria-label="Tắt mẹo"
            onClick={() => setTipOn(false)}
          >
            <CloseIcon />
          </button>
        </div>
      )}

      {/* Cột phải (gom trên + dưới chung flex cột để không bao giờ đè nhau trên màn hình thấp; giữa xuyên chuột) */}
      <div
        className="hd2-rcol"
        style={{
          top: "var(--safe-top)",
          right: "var(--safe-right)",
          bottom: "calc(var(--safe-bottom) + 8px)",
        }}
      >
        <section className="hd2-right">
          <div className="hd2-sys">
            {weather ? (
              <WeatherWidget
                weather={weather}
                night={isNight(clock)}
                clock={
                  <span className="num">
                    <Icon.clock className="hd2-clock-ic" /> {hhmm(clock)}
                  </span>
                }
              />
            ) : (
              <span
                className={`hd2-clock num${isNight(clock) ? " night" : ""}`}
                title="Giờ Việt Nam: trời sáng tối theo giờ thật"
              >
                <Icon.clock className="hd2-clock-ic" /> {hhmm(clock)}
              </span>
            )}
            <button
              type="button"
              className="sq hd2-app-shortcut"
              aria-label="Hộp thư"
              onClick={() => onMail?.()}
            >
              <Icon.mail />
              {mailBadge ? <b className="hb-badge">{mailBadge}</b> : null}
            </button>
            {onNotifications && (
              <button
                type="button"
                className="sq hd2-app-shortcut"
                aria-label={notificationBadge ? `Thông báo, ${notificationBadge} chưa đọc` : "Thông báo"}
                onClick={onNotifications}
              >
                <BellIcon />
                {notificationBadge ? <b className="hb-badge">{notificationBadge}</b> : null}
              </button>
            )}
            <button
              type="button"
              className="sq"
              aria-label="Cài đặt"
              onClick={() => setSettings(true)}
            >
              <Icon.settings />
              {prefs.seenNews !== LATEST_NEWS ? <b className="hb-badge">!</b> : null}
            </button>
          </div>
          <div className="hd2-col hd2-shortcuts">
            {((farmPhoto && !compact) || outdoorPosition) && (
              <div className="hd2-sys hd2-camera-action">
                {!(compact && outdoorRiding) && <PhotoMode bridge={bridge} />}
                {outdoorPosition && <button
                  type="button"
                  className="sq"
                  aria-label="Đặt lại camera"
                  title="Đặt lại camera (R)"
                  onClick={() => bridge.send({ type: "resetCamera" })}
                >
                  <GiCycle />
                </button>}
              </div>
            )}
            <RoundBtn guide={guide} onGuided={onGuided}
              icon="quests"
              label="Nhiệm vụ"
              badge={questBadge || undefined}
              onClick={() => onQuests?.()}
            />
            <RoundBtn guide={guide} onGuided={onGuided}
              icon="gifts"
              label="Quà"
              badge={giftBadge || undefined}
              onClick={() => onGifts?.()}
            />
          </div>
        </section>

        <section className="hd2-col hd2-main">
          <RoundBtn guide={guide} onGuided={onGuided}
            icon="friends"
            label="Bạn bè"
            badge={friendBadge || undefined}
            onClick={() => onFriends?.()}
          />
          <RoundBtn guide={guide} onGuided={onGuided} icon="bag" label="Túi" onClick={onInventory} />
          <RoundBtn guide={guide} onGuided={onGuided}
            icon="orders"
            label="Đơn hàng"
            badge={orderBadge || undefined}
            onClick={() => onOrders?.()}
          />
          <RoundBtn guide={guide} onGuided={onGuided} icon="kitchen" label="Bếp" onClick={() => onKitchen?.()} />
          <RoundBtn guide={guide} onGuided={onGuided}
            icon="market"
            label="Chợ trời"
            onClick={() => onMarket?.()}
          />
          <RoundBtn guide={guide} onGuided={onGuided} icon="shop" label="Cửa hàng" big onClick={onShop} />
          {onPhone && (
            <RoundBtn guide={guide} onGuided={onGuided} icon="phone" label="Điện thoại"
              badgeDot={phoneBadge} onClick={onPhone} />
          )}
        </section>
      </div>

      {!compact && (
        <HudChat chat={chat} profile={profile} chatSize={prefs.chatSize}
          chatOpen={chatOpen} showChatDot={showChatDot} onToggle={() => setChatExpanded(!chatOpen)} />
      )}
      {renderPhone?.(
        <HudChat chat={chat} profile={profile} chatSize={prefs.chatSize} embedded onRead={setSeenChatId} />,
        showChatDot,
      )}

      {reporting && <SupportPanel bridge={bridge} reportBug onClose={() => setReporting(false)} />}
      {newsReady && tutorialFinished && !settings && !reporting && (
        <NewsPopup seenNews={prefs.seenNews} setPref={setPref} />
      )}
      <GameSettings
        bridge={bridge}
        open={settings}
        onClose={() => setSettings(false)}
        onLogout={onLogout}
        onPasswordChanged={onPasswordChanged}
        onProfileChanged={onProfileChanged}
        prefs={prefs}
        setPref={setPref}
        colorGrading={colorGrading}
        renderer={renderer}
        fps={fps}
        tutorialFinished={tutorialFinished}
        player={{ username: profile.username, displayName: profile.displayName, level: profile.level, title: profile.activeTitleName, drivingLicenses: profile.drivingLicenses }}
      />
    </div>
  );
}
