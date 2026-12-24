"use client";

import React, { useEffect, useRef, useState } from "react";
import { loadingTips } from "@avoria/game-config";
import { GiAlert, GiLightBulb } from "./icons";

const TIPS = loadingTips({});

export interface LoadingAction {
  label: string;
  onClick: () => void;
}

export interface LoadingScreenProps {
  /** Dòng trạng thái chính trên thanh tiến độ. */
  label?: string;
  /** Mô tả ngắn dưới ảnh/logo (tên khu vực, bước đang nạp…). */
  description?: string;
  /** Ảnh minh hoạ/logo tuỳ chỉnh; mặc định logo Xóm Vườn. */
  image?: string;
  imageAlt?: string;
  /** Ảnh nền toàn màn hình (thay thế nền đồi cỏ mặc định khi truyền vào). */
  backgroundImage?: string;
  backgroundPending?: boolean;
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
  image = "/brand/xomvuon-logo.webp",
  imageAlt = "Xóm Vườn",
  backgroundImage,
  backgroundPending,
  progress,
  tips = TIPS,
  action,
}: LoadingScreenProps) {
  const [tip, setTip] = useState(0);
  const [decodedBackground, setDecodedBackground] = useState<string>();
  const [failedBackground, setFailedBackground] = useState<string>();
  const picture = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const node = picture.current;
    if (!node || !backgroundImage) return;
    let active = true;
    void node.decode().then(
      () => { if (active) setDecodedBackground(backgroundImage); },
      () => { if (active) setFailedBackground(backgroundImage); },
    );
    return () => { active = false; };
  }, [backgroundImage]);
  const firstTip = tips[0];
  useEffect(() => {
    setTip(0);
    if (tips.length <= 1) return;
    const id = setInterval(() => setTip((t) => (t + 1) % tips.length), 5000);
    return () => clearInterval(id);
  }, [firstTip, tips.length]);
  const pct = progress === undefined ? undefined : Math.max(0, Math.min(100, Math.round(progress)));
  const isCustomImg = image !== "/brand/xomvuon-logo.webp";
  const showBackground = backgroundImage && backgroundImage !== failedBackground;
  return (
    <div className={showBackground || backgroundPending ? "ls ls--picture" : "ls"}>
      {showBackground ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- ảnh tĩnh trong public, không cần tối ưu của next/image */}
          <img
            key={backgroundImage}
            ref={picture}
            className={decodedBackground === backgroundImage ? "ls-bg is-ready" : "ls-bg"}
            src={backgroundImage}
            alt=""
            aria-hidden
            fetchPriority="high"
          />
          <div className="ls-bg-scrim" aria-hidden />
        </>
      ) : backgroundPending ? null : (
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
        {description && <p className="ls-desc" role="status">{description}</p>}
        {error ? (
          <div className="ls-err" role="alert">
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
            {pct !== undefined && <div className="ls-progress-label" aria-hidden>{label} · {pct}%</div>}
            <div className="ls-bar" role="progressbar" aria-label={label} aria-valuenow={pct}>
              <i className={pct === undefined ? undefined : "ls-fill"} style={pct === undefined ? undefined : { width: `${pct}%` }} />
              {pct === undefined && <span>{label}</span>}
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
