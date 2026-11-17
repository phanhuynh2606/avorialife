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

/** Màn chờ vào vườn/phố kiểu web game: trời xanh, đồi cỏ, logo Avoria Life nảy nhẹ, thanh gỗ chạy hạt, mẹo chơi. */
export function LoadingScreen({
  error,
  onRetry,
  onBack,
  backLabel = "Về vườn",
  label = "Đang vào vườn…",
}: {
  error?: string | null;
  onRetry?: () => void;
  onBack?: () => void;
  backLabel?: string;
  label?: string;
}) {
  const [tip, setTip] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTip((t) => (t + 1) % TIPS.length), 3500);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="ls" role="status" aria-live="polite">
      <div className="ls-cloud c1" />
      <div className="ls-cloud c2" />
      <div className="ls-cloud c3" />
      <div className="ls-hill back" />
      <div className="ls-hill front" />
      <div className="ls-body">
        {/* eslint-disable-next-line @next/next/no-img-element -- ảnh tĩnh trong public, không cần tối ưu của next/image */}
        <img className="ls-logo" src="/brand/official.webp" alt="Avoria Life" />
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
              <i />
              <span>{label}</span>
            </div>
            <p className="ls-tip" key={tip}>
              <GiLightBulb aria-hidden />
              <span>{TIPS[tip]}</span>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
