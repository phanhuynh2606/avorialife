"use client";

import React, { useState } from "react";
import { GamePanel } from "./ui";

export type PhoneApp =
  | "seeds"
  | "sell"
  | "orders"
  | "friends"
  | "mail"
  | "map"
  | "events";

const APPS: { id: PhoneApp; icon: string; label: string; desc: string }[] = [
  { id: "seeds", icon: "🌱", label: "Hạt Giống", desc: "Mua hạt & phân bón" },
  { id: "sell", icon: "🧺", label: "Thu Mua", desc: "Bán nông sản cho Anh Tín" },
  { id: "orders", icon: "📦", label: "Đơn Hàng", desc: "Giao đơn lấy Xu & XP" },
  { id: "friends", icon: "🤝", label: "Bạn Bè", desc: "Thăm vườn, kết bạn" },
  { id: "mail", icon: "✉️", label: "Hộp Thư", desc: "Nhận thư & quà" },
  { id: "map", icon: "🗺️", label: "Bản Đồ", desc: "Tìm đường ngoài phố" },
  { id: "events", icon: "🎉", label: "Sự Kiện", desc: "Tin tức & hoạt động" },
];

/** Điện thoại trong game: gom 7 app dùng từ xa ở mọi nơi. */
export function PhonePanel({
  onClose,
  onOpenApp,
}: {
  onClose: () => void;
  onOpenApp: (app: PhoneApp) => void;
}) {
  const [eventNotice, setEventNotice] = useState(false);

  return (
    <GamePanel title="Điện thoại" icon={<span>📱</span>} onClose={onClose}>
      <div className="gpn-qlist">
        {eventNotice && (
          <div className="gpn-fcard">
            <div className="gpn-finfo">
              <strong>Sự kiện</strong>
              <small>Chưa có sự kiện đang diễn ra (sắp mở).</small>
            </div>
          </div>
        )}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(135px, 1fr))",
            gap: 8,
          }}
        >
          {APPS.map((app) => (
            <button
              key={app.id}
              type="button"
              className="gpn-btn"
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                gap: 4,
                padding: "10px 12px",
                textAlign: "left",
              }}
              onClick={() => {
                if (app.id === "events") {
                  setEventNotice(true);
                  return;
                }
                onOpenApp(app.id);
              }}
            >
              <span style={{ fontSize: 18 }}>
                {app.icon} <b>{app.label}</b>
              </span>
              <small style={{ opacity: 0.8 }}>{app.desc}</small>
            </button>
          ))}
        </div>
      </div>
    </GamePanel>
  );
}
