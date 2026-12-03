"use client";

// HUD trang chơi kiểu web game: trái trên tài nguyên + hồ sơ, phải trên đồng hồ/hộp thư/cài đặt + nhiệm vụ/quà,
// cột phải giữa các tính năng chính, trên giữa dải mẹo, trái dưới chat. HUD chỉ đọc số từ API và gửi lệnh qua bridge.
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { GiHouse } from "./icons";
import { WeatherWidget } from "./play/WeatherWidget";
import type { ChatMessageEvent, WorldWeather } from "@avoria/contracts";
import {
  CHAT_PROTOCOL_MAX_LENGTH,
  EMOTES,
  UNLOCKABLE_EMOTES,
  fromHanoiWorld,
  hanoiRoadNameAt,
  type EmoteCode,
  type Point,
} from "@avoria/game-config";
import type { GameBridge, Quality } from "@avoria/game-client";
import { AlertDialog, GamePanel, Segmented } from "./ui";
import { NotificationSettings } from "./notifications/NotificationSettings";
import { Icon, type IconName } from "./icons";
import { PlusIcon } from "./svgIcons";
import { DRIVE_MODES, loadSettings, saveSettings, type PlayerSettings } from "../lib/settings";
import { MobileDriveControls } from "./play/MobileDriveControls";
import { AudioSettings } from "./settings/AudioSettings";
import { LATEST_NEWS, WHATS_NEW } from "../lib/whats-new";
import { FPS_LIMITS } from "@avoria/game-client/bridge";

export type Profile = {
  id?: string;
  /** ID công khai tự sinh lúc đăng ký, bạn bè dùng để tìm và thăm vườn */
  username: string;
  displayName: string;
  activeTitleName?: string | null;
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

export interface HudChatProps {
  active: boolean;
  messages: ChatMessageEvent[];
  pending?: boolean;
  error?: string | null;
  onSend: (text: string) => void;
  onEmote: (code: EmoteCode) => void;
  onReport: (msg: ChatMessageEvent) => void;
}

const fmt = (n: number) => n.toLocaleString("vi-VN");
// Phím tắt thật đang có trong game (đổi phím ở đâu thì sửa danh sách này)
const KEYBINDS: [string, string][] = [
  ["W A S D / ←↑↓→", "Đi lại theo hướng camera"],
  ["Space", "Nhảy tại chỗ / chống tay vượt vật cản thấp"],
  ["Kéo chuột / chạm kéo", "Xoay camera · lăn chuột để gần/xa"],
  ["Bấm mặt đất", "Đi tới chỗ bấm"],
  ["E", "Mở ô đất gần nhất trong vườn / nói chuyện"],
  ["B", "Lên / xuống xe ngoài phố"],
  ["G", "Mở bảng gọi / đổi xe nhanh ngoài phố"],
  ["V", "Đổi góc nhìn khi đang lái xe"],
  ["M", "Mở / đóng bản đồ"],
  ["Esc", "Đóng bảng đang mở"],
];

const QUALITIES = [
  "Thấp",
  "Trung",
  "Cao",
] as const satisfies readonly Quality[];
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
  "Từ Cấp 5 dùng nút ⚡ Làm nhanh để thu, chăm, gieo cả vườn.",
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
  big,
  guide,
  onGuided,
  onClick,
}: {
  icon: IconName;
  label: string;
  badge?: number | string;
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
      aria-label={label}
    >
      <span className="hb-ic">{React.createElement(Icon[icon])}</span>
      {badge ? <b className="hb-badge">{badge}</b> : null}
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
  questBadge,
  giftBadge,
  friendBadge,
  orderBadge,
  mailBadge,
  notificationBadge,
  tutorialFinished = false,
  locationName = "Vườn nhà",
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
  tutorialFinished?: boolean;
  locationName?: string;
  outdoorPosition?: Point;
  visiting?: { username: string; displayName: string; level: number } | null;
  onGoHome?: () => void;
  chat?: HudChatProps;
}) {
  const [settings, setSettings] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [prefs, setPrefs] = useState<PlayerSettings>(loadSettings);
  const quality = prefs.quality;
  const [settingsTab, setSettingsTab] = useState("Chơi");
  const setPref = (patch: Partial<PlayerSettings>) =>
    setPrefs((p) => {
      const next = { ...p, ...patch };
      saveSettings(next);
      return next;
    });
  const [clock, setClock] = useState(vnHour);
  const [renderer, setRenderer] = useState("…");
  // Cảnh 3D báo renderer = đã nghe lệnh: gửi lại cài đặt đã lưu (gửi sớm hơn sẽ bị rơi)
  useEffect(() => {
    if (renderer === "…") return;
    bridge.send({ type: "setQuality", quality: prefs.quality });
    bridge.send({ type: "setFpsLimit", limit: prefs.limitFps });
    bridge.send({ type: "setCamera", speed: prefs.camSpeed, invertY: prefs.invertY });
    bridge.send({ type: "setPetNames", show: prefs.petNames });
  }, [bridge, renderer, prefs.quality, prefs.limitFps, prefs.camSpeed, prefs.invertY, prefs.petNames]);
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
  const [chatOpen, setChatOpen] = useState(true);
  const [chatInput, setChatInput] = useState("");
  const [emoteOpen, setEmoteOpen] = useState(false);
  const chatRef = useRef<HTMLElement | null>(null);
  const chatListRef = useRef<HTMLDivElement | null>(null);
  const lowEnergy = profile.energy < 20;
  const xpPct = Math.min(
    100,
    (Number(profile.currentXp) / Math.max(1, profile.xpToNextLevel)) * 100,
  );

  useEffect(() => {
    const el = chatRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const sync = () =>
      document.documentElement.style.setProperty(
        "--chat-h",
        `${Math.ceil(el.getBoundingClientRect().height)}px`,
      );
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => {
      ro.disconnect();
      document.documentElement.style.removeProperty("--chat-h");
    };
  }, [chatOpen]);

  useEffect(
    () =>
      bridge.onEvent((ev) => {
        if (ev.type === "ready")
          setRenderer(ev.gpu ? `${ev.backend} · ${ev.gpu}` : ev.backend);
        if (ev.type === "fps") setFps(ev.fps);
      }),
    [bridge],
  );
  useEffect(() => {
    const id = setInterval(() => setClock(vnHour()), 20_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!tipOn) return;
    const id = setInterval(() => setTip((t) => (t + 1) % TIPS.length), 9000);
    return () => clearInterval(id);
  }, [tipOn]);

  useEffect(() => {
    if (!chatOpen || !chatListRef.current) return;
    chatListRef.current.scrollTop = chatListRef.current.scrollHeight;
  }, [chatOpen, chat?.messages.length]);

  const submitChat = () => {
    if (!chat?.active || chat.pending) return;
    const text = chatInput.trim();
    if (!text) return;
    setChatInput("");
    chat.onSend(text);
  };

  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {outdoorPosition && !settings && (
        <MobileDriveControls bridge={bridge} mode={prefs.driveMode} leftHand={prefs.leftHand} sens={prefs.steerSens} />
      )}
      {/* Trái trên: hàng tài nguyên, dưới là avatar + cấp + XP + địa điểm */}
      <section
        className="hd2-left"
        style={{ ...corner, top: "var(--safe-top)", left: "var(--safe-left)" }}
      >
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
            <i className="ic" aria-hidden="true">🎟️</i>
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
              <i className="ic need" aria-hidden>🍚</i>
              <b className="num">{profile.hunger}</b>
            </span>
          )}
          {profile.mood != null && (
            <span className={`pill${profile.happy ? " happy" : ""}`} data-tip={profile.happy ? "Tâm trạng vui: được thêm XP" : "Tâm trạng: trà đá, giúp vườn bạn, nấu ăn… để vui lên"}>
              <i className="ic need" aria-hidden>{profile.happy ? "😊" : "😐"}</i>
              <b className="num">{profile.mood}</b>
            </span>
          )}
          {profile.clean != null && (
            <span className={`pill${profile.dirty ? " low" : ""}`} data-tip={profile.dirty ? "Sạch sẽ: đang lấm lem, nguồn vui chỉ cộng một nửa — ra giếng góc sân tắm" : "Sạch sẽ: làm việc sẽ lấm lem, ra giếng góc sân tắm"}>
              <i className="ic need" aria-hidden>🧼</i>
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
                  : [profile.displayName, profile.activeTitleName, outdoorPosition ? streetName ?? "Hà Nội" : locationName].filter(Boolean).join(" · ")}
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
          </div>
        </div>
        {pinned}
      </section>

      {/* Trên giữa: dải mẹo */}
      {tipOn && (
        <div
          className="hd2-tip"
          style={{
            ...corner,
            top: "calc(var(--safe-top) + 2px)",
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
            ✕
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
          {weather && <WeatherWidget weather={weather} />}
          <div className="hd2-sys">
            <span
              className={`hd2-clock num${isNight(clock) ? " night" : ""}`}
              title="Giờ Việt Nam: trời sáng tối theo giờ thật"
            >
              <Icon.clock className="hd2-clock-ic" /> {hhmm(clock)}
            </span>
            <button
              type="button"
              className="sq"
              aria-label="Hộp thư"
              onClick={() => onMail?.()}
            >
              <Icon.mail />
              {mailBadge ? <b className="hb-badge">{mailBadge}</b> : null}
            </button>
            {onNotifications && (
              <button
                type="button"
                className="sq"
                aria-label={notificationBadge ? `Thông báo, ${notificationBadge} chưa đọc` : "Thông báo"}
                onClick={onNotifications}
              >
                <span aria-hidden="true">🔔</span>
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
          <div className="hd2-col">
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
            <RoundBtn guide={guide} onGuided={onGuided} icon="phone" label="Điện thoại" onClick={onPhone} />
          )}
        </section>
      </div>

      {/* Trái dưới: chat có nút thu gọn, tự báo chiều cao --chat-h để BatchBar không bị đè */}
      <section
        ref={chatRef}
        className={`hd2-chat${chatOpen ? "" : " collapsed"}`}
        style={{
          ...corner,
          left: "var(--safe-left)",
          bottom: "var(--safe-bottom)",
        }}
      >
        <div className="hd2-chat-head">
          <span className="line dim">
            <Icon.chat />{" "}
            {chat?.active
              ? "Chat khu vực"
              : chatOpen
                ? "Chat khu vực sẽ mở khi ra phố"
                : "Chat khu vực"}
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            {chat?.active && (
              <button
                type="button"
                className="hd2-chat-tgl"
                aria-label="Chọn biểu cảm"
                title="Biểu cảm"
                onClick={() => setEmoteOpen((v) => !v)}
              >
                😊
              </button>
            )}
            <button
              type="button"
              className="hd2-chat-tgl"
              aria-expanded={chatOpen}
              aria-label={chatOpen ? "Thu gọn chat" : "Mở chat"}
              onClick={() => setChatOpen((v) => !v)}
            >
              {chatOpen ? "▾" : "▴"}
            </button>
          </div>
        </div>
        {chat?.active && emoteOpen && (
          <div className="hd2-emote-bar" role="menu" aria-label="Bảng biểu cảm">
            {EMOTES.filter(
              (e) =>
                !(UNLOCKABLE_EMOTES as readonly string[]).includes(e.code) ||
                profile.unlockedEmotes?.includes(e.code),
            ).map((e) => (
              <button
                key={e.code}
                type="button"
                className="hd2-emote-btn"
                title={e.label}
                aria-label={e.label}
                onClick={() => {
                  chat.onEmote(e.code);
                  setEmoteOpen(false);
                }}
              >
                <span>{e.icon}</span>
                <small>{e.label}</small>
              </button>
            ))}
          </div>
        )}
        {chatOpen && chat?.active && (
          <>
            <div ref={chatListRef} className="hd2-chat-list" aria-live="polite">
              {chat.messages.length === 0 ? (
                <div className="hd2-chat-empty">
                  Chưa có tin nhắn nào trong khu này.
                </div>
              ) : (
                chat.messages.map((m) => (
                  <div key={m.id} className="hd2-chat-row">
                    <span className="hd2-chat-msg">
                      <b>{m.senderName}:</b> {m.message}
                    </span>
                    {m.senderId !== profile.id &&
                      m.senderName !== profile.username && (
                        <button
                          type="button"
                          className="hd2-chat-rep"
                          title="Báo cáo tin nhắn"
                          aria-label={`Báo cáo ${m.senderName}`}
                          onClick={() => chat.onReport(m)}
                        >
                          ⚑
                        </button>
                      )}
                  </div>
                ))
              )}
            </div>
            {chat.error && (
              <div className="hd2-chat-err" role="alert">
                {chat.error}
              </div>
            )}
            <form
              className="hd2-chat-form"
              onSubmit={(e) => {
                e.preventDefault();
                submitChat();
              }}
            >
              <input
                value={chatInput}
                maxLength={CHAT_PROTOCOL_MAX_LENGTH}
                placeholder={
                  chat.pending
                    ? "Đang gửi…"
                    : "Nhập tin nhắn (tối đa 200 ký tự)…"
                }
                aria-label="Tin nhắn chat"
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  // Tránh Enter gửi sớm khi bộ gõ tiếng Việt/IME đang composing
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                }}
              />
              <button
                type="submit"
                className="hd2-chat-send"
                disabled={chat.pending || !chatInput.trim()}
              >
                Gửi
              </button>
            </form>
          </>
        )}
        {chatOpen && !chat?.active && (
          <input
            disabled
            placeholder="Nhập tin nhắn…"
            aria-label="Tin nhắn chat"
          />
        )}
      </section>

      {settings && (
        <GamePanel
          title="Cài đặt"
          icon={<Icon.settings />}
          onClose={() => setSettings(false)}
          size="sm"
        >
          <div style={{ display: "grid", gap: 16 }}>
            <Segmented
              label="Mục cài đặt"
              value={settingsTab}
              options={[
"Chơi",
"Âm thanh",
"Phím tắt",
"Thông báo",
"Có gì mới",
              ]}
              onChange={(t) => {
                setSettingsTab(t);
                if (t === "Có gì mới") setPref({ seenNews: LATEST_NEWS });
              }}
            />
            {settingsTab === "Chơi" && (
              <>
                <div className="gpn-section">
                  <b className="gpn-label">Đồ họa</b>
                  <Segmented label="Mức đồ họa" value={quality} options={QUALITIES} onChange={(q) => setPref({ quality: q })} />
                  <div className="gpn-row-wrap">
                    <label>
                      Giới hạn FPS{" "}
                      <select value={prefs.limitFps} onChange={(e) => {
                        const limitFps = FPS_LIMITS.find((fps) => String(fps) === e.target.value);
                        if (limitFps !== undefined) setPref({ limitFps });
                      }}>
                        {FPS_LIMITS.map((fps) => (
                          <option key={fps} value={fps}>{fps === 0 ? "Theo màn hình" : `${fps} FPS`}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <Link href="/huong-dan/do-hoa" target="_blank" prefetch={false} style={{ color: "#ffe1a0", fontSize: 13 }}>Game giật? Xem hướng dẫn</Link>
                </div>
                <div className="gpn-section">
                  <b className="gpn-label">Camera · độ nhạy xoay {prefs.camSpeed.toFixed(1)}×</b>
                  <input type="range" min={0.3} max={2} step={0.1} value={prefs.camSpeed} aria-label="Độ nhạy xoay camera"
                    onChange={(e) => setPref({ camSpeed: Number(e.target.value) })} />
                  <label className="gpn-check-row">
                    <input type="checkbox" checked={prefs.invertY} onChange={(e) => setPref({ invertY: e.target.checked })} />
                    <span>Đảo trục dọc khi kéo chuột xoay camera</span>
                  </label>
                  <label className="gpn-check-row">
                    <input type="checkbox" checked={prefs.petNames} onChange={(e) => setPref({ petNames: e.target.checked })} />
                    <span>Hiện tên thú cưng trên đầu</span>
                  </label>
                </div>
                <div className="gpn-section">
                  <b className="gpn-label">Điều khiển cảm ứng · độ nhạy lái {prefs.steerSens.toFixed(1)}×</b>
                  <Segmented label="Kiểu lái" value={DRIVE_MODES.find((m) => m.id === prefs.driveMode)?.label ?? DRIVE_MODES[0]!.label}
                    options={DRIVE_MODES.map((m) => m.label)}
                    onChange={(label) => { const m = DRIVE_MODES.find((d) => d.label === label); if (m) setPref({ driveMode: m.id }); }} />
                  <input type="range" min={0.5} max={1.5} step={0.1} value={prefs.steerSens} aria-label="Độ nhạy lái cảm ứng"
                    onChange={(e) => setPref({ steerSens: Number(e.target.value) })} />
                  <label className="gpn-check-row">
                    <input type="checkbox" checked={prefs.leftHand} onChange={(e) => setPref({ leftHand: e.target.checked })} />
                    <span>Lái tay trái (đổi bên vô lăng và ga/phanh)</span>
                  </label>
                </div>
                <div className="num" style={{ fontSize: 12, opacity: 0.72, overflowWrap: "anywhere" }}>
                  {renderer} · {fps} FPS
                </div>
                <a className="gpn-btn" href="/create" style={{ textDecoration: "none" }}>
                  Tủ đồ
                </a>
                <button className="gpn-btn danger" onClick={() => setConfirmLogout(true)}>
                  Đăng xuất
                </button>
              </>
            )}
            {settingsTab === "Âm thanh" && <AudioSettings />}
            {settingsTab === "Phím tắt" && (
              <dl className="set-keys">
                {KEYBINDS.map(([k, v]) => (
                  <React.Fragment key={k}>
                    <dt><kbd>{k}</kbd></dt>
                    <dd>{v}</dd>
                  </React.Fragment>
                ))}
              </dl>
            )}
            {settingsTab === "Thông báo" && <NotificationSettings tutorialFinished={tutorialFinished} />}
            {settingsTab === "Có gì mới" && <WhatsNew />}
          </div>
        </GamePanel>
      )}

      {confirmLogout && (
        <AlertDialog
          title="Đăng xuất?"
          message="Vườn của bạn vẫn được lưu, lần sau đăng nhập là chơi tiếp."
          cancel="Ở lại"
          action="Đăng xuất"
          destructive
          onCancel={() => setConfirmLogout(false)}
          onAction={() => {
            setConfirmLogout(false);
            onLogout();
          }}
        />
      )}
    </div>
  );
}

function WhatsNew() {
  return (
    <div className="set-news">
      {WHATS_NEW.map((n) => (
        <section key={n.version}>
          <b className="gpn-label">{n.date}</b>
          <ul>{n.items.map((it) => <li key={it}>{it}</li>)}</ul>
        </section>
      ))}
    </div>
  );
}
