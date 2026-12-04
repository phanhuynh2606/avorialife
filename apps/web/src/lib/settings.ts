"use client";

import { FPS_LIMITS, type FpsLimit } from "@avoria/game-client/bridge";
import type { Quality } from "@avoria/game-client";
import { useSyncExternalStore } from "react";

// Cài đặt riêng từng máy (localStorage); đọc/ghi bọc try vì trình duyệt ẩn danh có thể chặn
export interface PlayerSettings {
  quality: Quality;
  limitFps: FpsLimit;
  camSpeed: number;
  invertY: boolean;
  /** Phiên bản "Có gì mới" đã xem; khác bản mới nhất thì nút Cài đặt có chấm đỏ. */
  seenNews: string;
  /** Điều khiển cảm ứng ngoài phố: nút bấm / vô lăng / joystick. */
  driveMode: DriveMode;
  /** Người thuận tay trái: đổi bên cụm lái và cụm ga-phanh. */
  leftHand: boolean;
  /** Độ nhạy tay lái cảm ứng (0,5–1,5). */
  steerSens: number;
  /** Hiện nhãn tên trên đầu thú cưng (của mình và người khác). */
  petNames: boolean;
  /** Bản đồ nhỏ/lớn xoay theo hướng đi (hướng đi luôn ở trên) thay vì Bắc ở trên. */
  mapRotate: boolean;
  /** Tắt hiệu ứng chuyển động giao diện (bảng trượt, nảy, nhấp nháy) cho người dễ chóng mặt. */
  reduceMotion: boolean;
  /** Cỡ chữ khung chat (px). */
  chatSize: ChatSize;
}

export const CHAT_SIZES = [
  { px: 12, label: "Nhỏ" },
  { px: 14, label: "Vừa" },
  { px: 16, label: "Lớn" },
] as const;
export type ChatSize = (typeof CHAT_SIZES)[number]["px"];

export type DriveMode = "buttons" | "wheel" | "joystick";
export const DRIVE_MODES: { id: DriveMode; label: string }[] = [
  { id: "buttons", label: "Nút bấm" },
  { id: "wheel", label: "Vô lăng" },
  { id: "joystick", label: "Joystick" },
];

const KEY = "avoria.settings";
export const DEFAULT_SETTINGS: PlayerSettings = {
  quality: "Trung", limitFps: 0, camSpeed: 1, invertY: false, seenNews: "",
  driveMode: "buttons", leftHand: false, steerSens: 1, petNames: true, mapRotate: true, reduceMotion: false, chatSize: 12,
};

export function loadSettings(): PlayerSettings {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    const limitFps = stored?.limitFps === true ? 60 : FPS_LIMITS.find((fps) => fps === stored?.limitFps) ?? 0;
    return { ...DEFAULT_SETTINGS, ...stored, limitFps };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: PlayerSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    window.dispatchEvent(new Event(KEY));
  } catch {
    /* không lưu được thì chỉ có tác dụng tới khi tải lại trang */
  }
}

/** Đọc 1 cài đặt ở component không giữ prefs (bản đồ); đổi trong Cài đặt là cập nhật ngay. */
export function useSetting<K extends keyof PlayerSettings>(key: K): PlayerSettings[K] {
  return useSyncExternalStore(
    (fn) => (window.addEventListener(KEY, fn), () => window.removeEventListener(KEY, fn)),
    () => loadSettings()[key],
    () => DEFAULT_SETTINGS[key],
  );
}
