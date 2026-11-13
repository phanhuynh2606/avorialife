"use client";

// HUD trang chơi (task 19): trạng thái (tên, cấp, XP, Thể lực, Xu) ở 2 góc trên, nút hành động góc phải dưới,
// khung chat góc trái dưới. HUD chỉ đọc số từ API và gửi lệnh qua bridge, không tự tính luật game.
import React, { useEffect, useState } from "react";
import type { GameBridge, Quality } from "@avoria/game-client";

export type Profile = {
  displayName: string;
  level: number;
  currentXp: string;
  xpToNextLevel: number;
  energy: number;
  maxEnergy: number;
  gold: string;
};

const fmt = (n: number) => n.toLocaleString("vi-VN");

function Meter({
  value,
  max,
  color,
  label,
}: {
  value: number;
  max: number;
  color: string;
  label: string;
}) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      style={{
        height: 8,
        borderRadius: 4,
        background: "rgba(0,0,0,0.35)",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          width: `${pct}%`,
          height: "100%",
          background: color,
          transition: "width 0.4s",
        }}
      />
    </div>
  );
}

const corner: React.CSSProperties = {
  position: "absolute",
  pointerEvents: "auto",
};

export function Hud({
  profile,
  bridge,
  onInventory,
  onLogout,
}: {
  profile: Profile;
  bridge: GameBridge;
  onInventory: () => void;
  onLogout: () => void;
}) {
  const [settings, setSettings] = useState(false);
  const [quality, setQuality] = useState<Quality>("Trung");
  const [renderer, setRenderer] = useState("…");
  const [fps, setFps] = useState(0);
  const lowEnergy = profile.energy < 20;

  useEffect(
    () =>
      bridge.onEvent((ev) => {
        if (ev.type === "ready")
          setRenderer(ev.gpu ? `${ev.backend} · ${ev.gpu}` : ev.backend);
        if (ev.type === "fps") setFps(ev.fps);
      }),
    [bridge],
  );

  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {/* Trái trên: nhân vật, cấp, XP */}
      <section
        className="panel"
        style={{
          ...corner,
          top: "var(--safe-top)",
          left: "var(--safe-left)",
          width: "min(280px, 46vw)",
          padding: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            aria-label={`Cấp ${profile.level}`}
            className="num"
            style={{
              flex: "0 0 40px",
              height: 40,
              borderRadius: 10,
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
            <strong
              style={{
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {profile.displayName}
            </strong>
            <Meter
              value={Number(profile.currentXp)}
              max={profile.xpToNextLevel}
              color="var(--xp)"
              label="Kinh nghiệm"
            />
            <span
              className="num"
              style={{ fontSize: 12, color: "var(--text-dim)" }}
            >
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
          padding: 10,
          display: "grid",
          gap: 8,
        }}
      >
        <div style={{ display: "grid", gap: 4 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: 13,
            }}
          >
            <span>⚡ Thể lực</span>
            <span
              className="num"
              style={{ color: lowEnergy ? "var(--danger)" : undefined }}
            >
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
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 14,
          }}
        >
          <span>🪙 Xu</span>
          <strong className="num" style={{ color: "var(--gold)" }}>
            {fmt(Number(profile.gold))}
          </strong>
        </div>
      </section>

      {/* Trái dưới: chat (mở khi có Zone Gateway, task 20/21) */}
      <section
        className="panel"
        style={{
          ...corner,
          left: "var(--safe-left)",
          bottom: "var(--safe-bottom)",
          width: "min(320px, 60vw)",
          padding: 8,
          display: "grid",
          gap: 6,
        }}
      >
        <div style={{ fontSize: 13, color: "var(--text-dim)" }}>
          💬 Chat khu vực sẽ mở khi ra phố
        </div>
        <input
          disabled
          placeholder="Nhập tin nhắn…"
          aria-label="Tin nhắn chat"
          style={{
            minHeight: 36,
            borderRadius: 8,
            border: "1px solid var(--panel-edge)",
            background: "rgba(0,0,0,0.25)",
            color: "var(--text)",
            padding: "0 10px",
          }}
        />
      </section>

      {/* Phải dưới: nút hành động */}
      <nav
        style={{
          ...corner,
          right: "var(--safe-right)",
          bottom: "var(--safe-bottom)",
          display: "flex",
          gap: 8,
        }}
        aria-label="Hành động"
      >
        <button
          className="btn panel"
          onClick={() => setSettings(!settings)}
          aria-expanded={settings}
        >
          ⚙️ <span>Cài đặt</span>
        </button>
        <button className="btn btn-primary" onClick={onInventory}>
          🎒 <span>Túi đồ</span>
        </button>
      </nav>

      {settings && (
        <section
          className="panel"
          role="dialog"
          aria-label="Cài đặt"
          style={{
            ...corner,
            right: "var(--safe-right)",
            bottom: "calc(var(--safe-bottom) + 56px)",
            width: "min(300px, 90vw)",
            padding: 12,
            display: "grid",
            gap: 10,
          }}
        >
          <strong>Đồ họa</strong>
          <div style={{ display: "flex", gap: 6 }}>
            {(["Thấp", "Trung", "Cao"] as Quality[]).map((q) => (
              <button
                key={q}
                className={`btn ${quality === q ? "btn-primary" : ""}`}
                style={{ flex: 1, padding: 0 }}
                aria-pressed={quality === q}
                onClick={() => {
                  setQuality(q);
                  bridge.send({ type: "setQuality", quality: q });
                }}
              >
                {q}
              </button>
            ))}
          </div>
          <div
            className="num"
            style={{
              fontSize: 12,
              color: "var(--text-dim)",
              overflowWrap: "anywhere",
            }}
          >
            {renderer} · {fps} FPS
          </div>
          <button className="btn" onClick={onLogout}>
            Đăng xuất
          </button>
        </section>
      )}
    </div>
  );
}
