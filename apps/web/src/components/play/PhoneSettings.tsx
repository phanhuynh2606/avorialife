"use client";

import { useEffect, useState } from "react";
import styles from "./PhoneSettings.module.css";

export const PHONE_WALLPAPERS = [
  { id: "ho-guom", name: "Hồ Gươm bình minh" },
  { id: "dong-lua", name: "Đồng lúa" },
  { id: "pho-dem", name: "Phố cổ về đêm" },
  { id: "doi-chieu", name: "Đồi chiều" },
] as const;
export type PhoneWallpaper = (typeof PHONE_WALLPAPERS)[number]["id"];

const KEY = "avoria.phone.wallpaper";
export const wallpaperUrl = (id: PhoneWallpaper) => `/images/phone/wallpaper-${id}.webp`;

/** Hình nền điện thoại lưu theo máy, như cài đặt của điện thoại thật. */
export function usePhoneWallpaper() {
  const [wallpaper, setWallpaper] = useState<PhoneWallpaper>(PHONE_WALLPAPERS[0].id);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (PHONE_WALLPAPERS.some(({ id }) => id === saved)) setWallpaper(saved as PhoneWallpaper);
    } catch {}
  }, []);
  const choose = (id: PhoneWallpaper) => {
    setWallpaper(id);
    try {
      localStorage.setItem(KEY, id);
    } catch {}
  };
  return [wallpaper, choose] as const;
}

export function PhoneSettings({
  wallpaper,
  onWallpaper,
}: {
  wallpaper: PhoneWallpaper;
  onWallpaper: (id: PhoneWallpaper) => void;
}) {
  return (
    <div>
      <h3 className={styles.label}>Hình nền</h3>
      <div className={styles.grid} role="radiogroup" aria-label="Hình nền điện thoại">
        {PHONE_WALLPAPERS.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={wallpaper === id}
            className={styles.opt}
            onClick={() => onWallpaper(id)}
          >
            <img src={wallpaperUrl(id)} alt="" draggable={false} loading="lazy" />
            <span>{name}</span>
          </button>
        ))}
      </div>
      <p className={styles.foot}>Hình nền lưu trên máy này.</p>
    </div>
  );
}
