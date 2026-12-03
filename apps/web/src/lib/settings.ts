"use client";

import { FPS_LIMITS, type FpsLimit } from "@avoria/game-client/bridge";
import type { Quality } from "@avoria/game-client";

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
}

export type DriveMode = "buttons" | "wheel" | "joystick";
export const DRIVE_MODES: { id: DriveMode; label: string }[] = [
  { id: "buttons", label: "Nút bấm" },
  { id: "wheel", label: "Vô lăng" },
  { id: "joystick", label: "Joystick" },
];

const KEY = "avoria.settings";
export const DEFAULT_SETTINGS: PlayerSettings = {
  quality: "Trung", limitFps: 0, camSpeed: 1, invertY: false, seenNews: "",
  driveMode: "buttons", leftHand: false, steerSens: 1, petNames: true,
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
  } catch {
    /* không lưu được thì chỉ có tác dụng tới khi tải lại trang */
  }
}
