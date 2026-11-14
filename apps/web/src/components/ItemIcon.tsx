"use client";

import React from "react";

// Hình cây theo loại (dùng chung cho gói hạt và nông sản)
const CROP: Record<string, string> = {
  wheat: "🌾", carrot: "🥕", corn: "🌽", tomato: "🍅", strawberry: "🍓", potato: "🥔", watermelon: "🍉", peanut: "🥜",
  sunflower: "🌻", onion: "🧅", aloe: "🪴", pumpkin: "🎃", chili: "🌶️", sugarcane: "🎋", rose: "🌹",
};
// Màu viền gói hạt theo loại để nhìn lướt cũng phân biệt
const TINT: Record<string, string> = {
  wheat: "#d9a83a", carrot: "#e8762a", corn: "#e3b737", tomato: "#d8352a", strawberry: "#e0405a", potato: "#9a6a3a",
  watermelon: "#3f8f3a", peanut: "#b08350", sunflower: "#e3b737", onion: "#9a5a8a", aloe: "#5f9a6a", pumpkin: "#e98a2a",
  chili: "#c8302a", sugarcane: "#8fa83a", rose: "#d84a7a",
};
const BY_TYPE: Record<string, string> = { ANIMAL_FEED: "🌾", FASHION: "👕", TOOL: "🛠️", FOOD: "🍲", MATERIAL: "📦" };
// Mã đã có ảnh trong public/icons (xem README ở đó); trống = dùng bản vẽ sẵn
const IMAGE_ICONS = new Set<string>([]);

const cropOf = (code: string) => code.replace(/^(seed|crop)_/, "");
export const cropEmoji = (code: string) => CROP[cropOf(code)] ?? "🌱";

/**
 * Icon vật phẩm dùng chung (túi đồ, bảng ô đất, NPC): hạt giống = gói hạt giấy có chữ "Hạt",
 * nông sản = chính quả/củ trên nền tròn — để hạt và nông sản cùng loại không bị nhầm.
 */
export function ItemIcon({ code, type, size = 40 }: { code: string; type?: string; size?: number }) {
  if (IMAGE_ICONS.has(code))
    // eslint-disable-next-line @next/next/no-img-element -- icon tĩnh nhỏ trong public
    return <img src={`/icons/${code}.webp`} alt="" width={size} height={size} />;
  const style = { "--sz": `${size}px`, "--tint": TINT[cropOf(code)] ?? "#8a6a48" } as React.CSSProperties;
  if (code.startsWith("seed_") || type === "SEED")
    return (
      <span className="ii-seed" style={style} aria-hidden>
        <span className="ii-art">{cropEmoji(code)}</span>
        <span className="ii-tag">Hạt</span>
      </span>
    );
  if (code.startsWith("crop_") || type === "CROP")
    return (
      <span className="ii-crop" style={style} aria-hidden>
        {cropEmoji(code)}
      </span>
    );
  return (
    <span className="ii-crop plain" style={style} aria-hidden>
      {BY_TYPE[type ?? ""] ?? "📦"}
    </span>
  );
}
