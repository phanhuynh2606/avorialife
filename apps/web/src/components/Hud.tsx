"use client";

// HUD trang chơi (task 19): trạng thái (tên, cấp, XP, Thể lực, Xu) ở 2 góc trên, Tab Bar ở giữa đáy, chat góc trái dưới.
// HUD chỉ đọc số từ API và gửi lệnh qua bridge, không tự tính luật game. Giao diện theo Liquid Glass (bộ Figma iOS 27).
import React, { useEffect, useState } from "react";
import type { GameBridge, Quality } from "@avoria/game-client";
import { AlertDialog, Segmented, Sheet, Slider, TabBar } from "./ui";

export type Profile = {
  /** ID công khai tự sinh lúc đăng ký, bạn bè dùng để tìm và thăm vườn */
  username: string;
  displayName: string;
  level: number;
  currentXp: string;
  xpToNextLevel: number;
  energy: number;
  maxEnergy: number;
  gold: string;
};

const fmt = (n: number) => n.toLocaleString("vi-VN");
const QUALITIES = ["Thấp", "Trung", "Cao"] as const satisfies readonly Quality[];
// Giờ Việt Nam (UTC+7) dạng số thực, khớp đồng hồ ánh sáng của cảnh
const vnHour = () => (Date.now() / 3_600_000 + 7) % 24;
const hhmm = (h: number) =>
  `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.round((h % 1) * 60) % 60).padStart(2, "0")}`;

/** Thanh đo dùng rãnh Slider của kit (6 px, bo 3). */
function Meter({ value, max, color, label }: { value: number; max: number; color: string; label: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      style={{ height: 6, borderRadius: 3, background: "rgba(120,120,120,0.2)", overflow: "hidden" }}
    >
      <div style={{ width: `${pct}%`, height: "100%", borderRadius: 3, background: color, transition: "width 0.4s" }} />
    </div>
  );
}

const corner: React.CSSProperties = { position: "absolute", pointerEvents: "auto" };
const TABS = [
  { id: "garden", symbol: "🌿", label: "Vườn" },
  { id: "bag", symbol: "🎒", label: "Túi đồ" },
  { id: "settings", symbol: "⚙️", label: "Cài đặt" },
];

export function Hud({
  profile,
  bridge,
  inventoryOpen,
  onInventory,
  onLogout,
}: {
  profile: Profile;
  bridge: GameBridge;
  inventoryOpen: boolean;
  onInventory: () => void;
  onLogout: () => void;
}) {
  const [settings, setSettings] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [quality, setQuality] = useState<Quality>("Trung");
  const [hour, setHour] = useState(vnHour);
  const [renderer, setRenderer] = useState("…");
  const [fps, setFps] = useState(0);
  const lowEnergy = profile.energy < 20;

  useEffect(
    () =>
      bridge.onEvent((ev) => {
        if (ev.type === "ready") setRenderer(ev.gpu ? `${ev.backend} · ${ev.gpu}` : ev.backend);
        if (ev.type === "fps") setFps(ev.fps);
      }),
    [bridge],
  );

  const current = settings ? "settings" : inventoryOpen ? "bag" : "garden";
  const select = (id: string) => {
    setSettings(id === "settings");
    if (id === "bag") onInventory();
  };

  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {/* Trái trên: nhân vật, cấp, XP */}
      <section
        className="panel"
        style={{ ...corner, top: "var(--safe-top)", left: "var(--safe-left)", width: "min(280px, 46vw)", padding: 10 }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            aria-label={`Cấp ${profile.level}`}
            className="num"
            style={{
              flex: "0 0 40px",
              height: 40,
              borderRadius: 100,
              display: "grid",
              placeItems: "center",
              background: "var(--xp)",
              color: "#2b1d06",
              fontWeight: 700,
            }}
          >
            {profile.level}
          </div>
          <div style={{ minWidth: 0, flex: 1, display: "grid", gap: 4 }}>
            <strong style={{ fontSize: 15, fontWeight: 590, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {profile.displayName}{" "}
              <span className="num" style={{ fontSize: 12, fontWeight: 400, color: "var(--text-dim)" }}>ID {profile.username}</span>
            </strong>
            <Meter value={Number(profile.currentXp)} max={profile.xpToNextLevel} color="var(--xp)" label="Kinh nghiệm" />
            <span className="num" style={{ fontSize: 12, color: "var(--text-dim)" }}>
              {fmt(Number(profile.currentXp))}/{fmt(profile.xpToNextLevel)} XP
            </span>
          </div>
        </div>
      </section>

      {/* Phải trên: Thể lực và Xu */}
      <section
        className="panel"
        style={{
          ...corner,
          top: "var(--safe-top)",
          right: "var(--safe-right)",
          width: "min(220px, 44vw)",
          padding: "10px 14px",
          display: "grid",
          gap: 8,
        }}
      >
        <div style={{ display: "grid", gap: 4 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
            <span>⚡ Thể lực</span>
            <span className="num" style={{ color: lowEnergy ? "var(--danger)" : undefined }}>
              {profile.energy}/{profile.maxEnergy}
            </span>
          </div>
          <Meter
            value={profile.energy}
            max={profile.maxEnergy}
            color={lowEnergy ? "var(--danger)" : "var(--energy)"}
            label="Thể lực"
          />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
          <span>🪙 Xu</span>
          <strong className="num" style={{ color: "var(--gold)" }}>
            {fmt(Number(profile.gold))}
          </strong>
        </div>
      </section>

      {/* Trái dưới, trên Tab Bar: chat (mở khi có Zone Gateway, task 20/21) */}
      <section
        className="panel"
        style={{
          ...corner,
          left: "var(--safe-left)",
          bottom: "calc(var(--safe-bottom) + 74px)",
          width: "min(320px, 60vw)",
          padding: 8,
          display: "grid",
          gap: 6,
        }}
      >
        <div style={{ fontSize: 13, color: "var(--text-dim)", padding: "0 8px" }}>💬 Chat khu vực sẽ mở khi ra phố</div>
        <div className="field">
          <input disabled placeholder="Nhập tin nhắn…" aria-label="Tin nhắn chat" style={{ minHeight: 40, fontSize: 15 }} />
        </div>
      </section>

      {/* Giữa đáy: Tab Bar */}
      <div style={{ ...corner, left: "50%", bottom: "var(--safe-bottom)", translate: "-50% 0" }}>
        <TabBar tabs={TABS} current={current} onSelect={select} />
      </div>

      {settings && (
        <Sheet title="Cài đặt" onClose={() => setSettings(false)}>
          <div style={{ display: "grid", gap: 18 }}>
            <div style={{ display: "grid", gap: 8 }}>
              <div className="field">
                <label>Đồ họa</label>
              </div>
              <Segmented
                label="Mức đồ họa"
                value={quality}
                options={QUALITIES}
                onChange={(q) => {
                  setQuality(q);
                  bridge.send({ type: "setQuality", quality: q });
                }}
              />
            </div>
            <div style={{ display: "grid", gap: 4 }}>
              <div className="field">
                <label>Xem thử ánh sáng lúc {hhmm(hour)} (tự về giờ thật sau 1 phút)</label>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "0 16px" }}>
                <span aria-hidden style={{ color: "var(--text-dim)" }}>🌙</span>
                <Slider
                  label="Giờ trong ngày"
                  value={hour}
                  min={0}
                  max={23.75}
                  step={0.25}
                  onChange={(h) => {
                    setHour(h);
                    bridge.send({ type: "setHour", hour: h });
                  }}
                />
                <span aria-hidden style={{ color: "var(--text-dim)" }}>☀️</span>
              </div>
            </div>
            <div className="num" style={{ fontSize: 12, color: "var(--text-dim)", overflowWrap: "anywhere", padding: "0 16px" }}>
              {renderer} · {fps} FPS
            </div>
            <button className="btn" style={{ color: "var(--danger)" }} onClick={() => setConfirmLogout(true)}>
              Đăng xuất
            </button>
          </div>
        </Sheet>
      )}

      {confirmLogout && (
        <AlertDialog
          title="Đăng xuất?"
          message="Vườn của bạn vẫn được lưu, lần sau đăng nhập là chơi tiếp."
          cancel="Ở lại"
          action="Đăng xuất"
          destructive
          onCancel={() => setConfirmLogout(false)}
          onAction={onLogout}
        />
      )}
    </div>
  );
}
