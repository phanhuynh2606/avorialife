"use client";

import React, { useEffect, useState } from "react";

// Mẹo xoay vòng trong lúc chờ: vừa đỡ sốt ruột vừa dạy luật chơi
const TIPS = [
  "Giữ Shift để chạy nhanh gấp đôi.",
  "Nhớ tưới nước, bắt sâu, làm cỏ để cây khỏe nhé!",
  "Mua hạt giống ở Chú Sáu ngoài ngõ, bán nông sản cho Anh Tín.",
  "Cây khế trước nhà ra quả theo lứa, chín là hái được.",
  "Bấm E khi đứng gần ô đất hoặc NPC để thao tác nhanh.",
];

/** Màn chờ vào vườn kiểu web game: trời xanh, đồi cỏ, logo Avoria Life nảy nhẹ, thanh gỗ chạy hạt, mẹo chơi. */
export function LoadingScreen({ error, onRetry }: { error?: string | null; onRetry?: () => void }) {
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
            <span>⚠️ {error}</span>
            <button type="button" className="gp-big" onClick={onRetry}>
              Thử lại
            </button>
          </div>
        ) : (
          <>
            <div className="ls-bar">
              <i />
              <span>Đang vào vườn…</span>
            </div>
            <p className="ls-tip" key={tip}>
              💡 {TIPS[tip]}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
