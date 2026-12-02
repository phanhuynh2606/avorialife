"use client";

import React, { useEffect, useState } from "react";
import { GiAlert, GiLightBulb } from "./icons";

// Mẹo xoay vòng trong lúc chờ: vừa đỡ sốt ruột vừa dạy luật chơi
const TIPS = [
  "Giữ phím Shift khi đi bộ để chạy nhanh hơn.",
  "Nhớ tưới nước, bắt sâu, làm cỏ để cây khỏe nhé!",
  "Mua hạt giống ở Chú Sáu ngoài ngõ, bán nông sản cho Anh Tín.",
  "Bước vào cổng sắt ngoài ngõ để ra Phố gặp mọi người.",
  "Bấm E khi đứng gần ô đất hoặc NPC để thao tác nhanh.",
];

export interface LoadingAction {
  label: string;
  onClick: () => void;
}

export interface LoadingScreenProps {
  /** Dòng trạng thái chính trên thanh tiến độ. */
  label?: string;
  /** Mô tả ngắn dưới ảnh/logo (tên khu vực, bước đang nạp…). */
  description?: string;
  /** Ảnh minh hoạ/logo tuỳ chỉnh; mặc định logo Avoria Life. */
  image?: string;
  imageAlt?: string;
  /** Ảnh nền toàn màn hình (thay thế nền đồi cỏ mặc định khi truyền vào). */
  backgroundImage?: string;
  /** Tiến độ 0–100; bỏ trống = thanh sọc chạy liên tục. */
  progress?: number;
  /** Mẹo xoay vòng riêng cho màn này; truyền [] để ẩn mẹo. */
  tips?: readonly string[];
  /** Nút hành động tuỳ chọn trong lúc đang nạp (vd. Quay lại, Huỷ). */
  action?: LoadingAction;
  error?: string | null;
  onRetry?: () => void;
  onBack?: () => void;
  backLabel?: string;
}

/** Màn chờ chuyển cảnh dùng chung (vào vườn, ra phố, đổi đồ họa…), hỗ trợ tuỳ biến ảnh, chữ, mô tả, tiến độ và nút bấm. */
export function LoadingScreen({
  error,
  onRetry,
  onBack,
  backLabel = "Về vườn",
  label = "Đang vào vườn…",
  description,
  image = "/brand/official.webp",
  imageAlt = "Avoria Life",
  backgroundImage,
  progress,
  tips = TIPS,
  action,
}: LoadingScreenProps) {
  const [tip, setTip] = useState(0);
  useEffect(() => {
    if (tips.length <= 1) return;
    const id = setInterval(() => setTip((t) => (t + 1) % tips.length), 3500);
    return () => clearInterval(id);
  }, [tips.length]);
  const pct = progress === undefined ? undefined : Math.max(0, Math.min(100, Math.round(progress)));
  const isCustomImg = image !== "/brand/official.webp";
  return (
    <div className="ls" role="status" aria-live="polite">
      {backgroundImage ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- ảnh tĩnh trong public, không cần tối ưu của next/image */}
          <img className="ls-bg" src={backgroundImage} alt="" aria-hidden />
          <div className="ls-bg-scrim" aria-hidden />
        </>
      ) : (
        <>
          <div className="ls-cloud c1" />
          <div className="ls-cloud c2" />
          <div className="ls-cloud c3" />
          <div className="ls-hill back" />
          <div className="ls-hill front" />
        </>
      )}
      <div className="ls-body">
        {/* eslint-disable-next-line @next/next/no-img-element -- ảnh tĩnh trong public, không cần tối ưu của next/image */}
        <img className={isCustomImg ? "ls-img" : "ls-logo"} src={image} alt={imageAlt} fetchPriority="high" decoding="async" />
        {description && <p className="ls-desc">{description}</p>}
        {error ? (
          <div className="ls-err">
            <span className="ls-err-msg">
              <GiAlert aria-hidden /> {error}
            </span>
            <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
              {onRetry && (
                <button type="button" className="gp-big" onClick={onRetry}>
                  Thử lại
                </button>
              )}
              {onBack && (
                <button type="button" className="gp-big" onClick={onBack}>
                  {backLabel}
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="ls-bar">
              <i style={pct === undefined ? undefined : { width: `${pct}%`, right: "auto", transition: "width 0.2s ease-out" }} />
              <span>{pct === undefined ? label : `${label} (${pct}%)`}</span>
            </div>
            {tips.length > 0 && (
              <p className="ls-tip" key={tip % tips.length}>
                <GiLightBulb aria-hidden />
                <span>{tips[tip % tips.length]}</span>
              </p>
            )}
            {action && (
              <button type="button" className="gp-big ls-act" onClick={action.onClick}>
                {action.label}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
