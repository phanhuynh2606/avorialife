"use client";

import { CAMERA_FOV, COLOR_PRESETS, FPS_LIMITS, type ColorPreset, clampCameraFov, type FpsLimit, type QualityPreference, type WalkView } from "@avoria/game-client/bridge";
import { useSyncExternalStore } from "react";
import { RADIO_CHANNELS } from "@avoria/game-config";

// Cài đặt riêng từng máy (localStorage); đọc/ghi bọc try vì trình duyệt ẩn danh có thể chặn
export interface PlayerSettings {
  radioChannel: string | null;
  quality: QualityPreference;
  colorPreset: ColorPreset;
  limitFps: FpsLimit;
  camSpeed: number;
  fovDeg: number;
  walkView: WalkView;
  invertY: boolean;
  /** Phiên bản "Có gì mới" đã xem; khác bản mới nhất thì nút Cài đặt có chấm đỏ. */
  seenNews: string;
  /** Điều khiển cảm ứng ngoài phố: nút bấm / vô lăng / joystick. */
  driveMode: DriveMode;
  /** Hiển thị cụm lái cảm ứng: tự động theo màn hình chạm / luôn bật / tắt. */
  touchControls: TouchControlMode;
  /** Thu gọn nút xe và Chat mỗi lần lên xe trên màn hình nhỏ. */
  autoCollapseDrivingHud: boolean;
  /** Người thuận tay trái: đổi bên cụm lái và cụm ga-phanh. */
  leftHand: boolean;
  /** Độ nhạy tay lái cảm ứng (0,5–1,5). */
  steerSens: number;
  /** Tỉ lệ cỡ nút lái cảm ứng (0,8–1,25). */
  btnSize: number;
  /** Độ rõ nút lái cảm ứng (0,5–1). */
  btnOpacity: number;
  /** Nâng độ cao cụm lái cảm ứng (0–48px, hữu ích cho tablet hoặc máy đeo ốp dày). */
  btnHeight: number;
  /** Rung nhẹ khi bấm nút lái cảm ứng (nếu máy hỗ trợ). */
  haptic: boolean;
  /** Hiện bộ đếm FPS nhỏ ở góc màn hình. */
  showFps: boolean;
  /** Tiết kiệm pin: ưu tiên 30 FPS và giảm hiệu ứng giao diện nặng. */
  batterySaver: boolean;
  envEffects: boolean;
  /** Hỏi xác nhận trước khi tiêu số Xu/Gem lớn. */
  confirmBigSpend: boolean;
  /** Cỡ chữ toàn giao diện (1 / 1.15 / 1.3). */
  fontScale: FontScale;
  /** Chế độ tương phản cao cho chữ và viền khung. */
  highContrast: boolean;
  /** Âm báo "ting" nhắc rẽ dẫn đường. */
  gpsSound: boolean;
  /** Âm thanh thông báo tin nhắn chat khu vực. */
  chatSound: boolean;
  chatDot: boolean;
  /** Hiện nhãn tên trên đầu thú cưng (của mình và người khác). */
  petNames: boolean;
  cropLabels: boolean;
  /** Bản đồ nhỏ xoay theo hướng đi khi xem Quanh tôi. */
  mapRotate: boolean;
  /** Tắt hiệu ứng chuyển động giao diện (bảng trượt, nảy, nhấp nháy) cho người dễ chóng mặt. */
  reduceMotion: boolean;
  /** Cỡ chữ khung chat (px). */
  chatSize: ChatSize;
}

export const TOUCH_MODES = [
  { id: "auto", label: "Tự động" },
  { id: "on", label: "Bật" },
  { id: "off", label: "Tắt" },
] as const;
export type TouchControlMode = (typeof TOUCH_MODES)[number]["id"];

export const FONT_SCALES = [
  { value: 1, label: "100%" },
  { value: 1.15, label: "115%" },
  { value: 1.3, label: "130%" },
] as const;
export type FontScale = (typeof FONT_SCALES)[number]["value"];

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
let sessionSettings: PlayerSettings | undefined;
export const DEFAULT_SETTINGS: PlayerSettings = {
  radioChannel: null,
  quality: "auto",
  colorPreset: "default",
  limitFps: 0,
  camSpeed: 1,
  fovDeg: CAMERA_FOV.default,
  walkView: "standard",
  invertY: false,
  seenNews: "",
  driveMode: "buttons",
  autoCollapseDrivingHud: true,
  touchControls: "auto",
  leftHand: false,
  steerSens: 1,
  btnSize: 1,
  btnOpacity: 0.9,
  btnHeight: 0,
  haptic: true,
  showFps: false,
  batterySaver: false,
  envEffects: true,
  confirmBigSpend: true,
  fontScale: 1,
  highContrast: false,
  gpsSound: true,
  chatSound: true,
  chatDot: true,
  petNames: true,
  cropLabels: true,
  mapRotate: true,
  reduceMotion: false,
  chatSize: 12,
};

export function loadSettings(): PlayerSettings {
  if (sessionSettings) return sessionSettings;
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    const limitFps = stored?.limitFps === true ? 60 : FPS_LIMITS.find((fps) => fps === stored?.limitFps) ?? 0;
    const quality = (["Thấp", "Trung", "Cao", "auto"] as const).find((preset) => preset === stored?.quality) ?? DEFAULT_SETTINGS.quality;
    return {
      ...DEFAULT_SETTINGS, ...stored, quality, limitFps,
      autoCollapseDrivingHud: stored?.autoCollapseDrivingHud !== false,
      colorPreset: COLOR_PRESETS.find((preset) => preset === stored?.colorPreset) ?? DEFAULT_SETTINGS.colorPreset,
      radioChannel: RADIO_CHANNELS.find((channel) => channel.id === stored?.radioChannel)?.id ?? null,
      fovDeg: clampCameraFov(stored?.fovDeg),
      walkView: stored?.walkView === "close" ? "close" : "standard",
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

// Đây là ngưỡng nhắc thao tác trên UI, không tham gia tính giá hay kiểm tra số dư.
export function shouldConfirmBigSpend(total: number, gems: boolean) {
  return total >= (gems ? 100 : 10_000);
}

export function playbackSettings({ batterySaver, limitFps, envEffects, reduceMotion }: PlayerSettings) {
  return {
    limitFps: batterySaver ? 30 as const : limitFps,
    envEffects: envEffects && !batterySaver,
    reduceMotion: reduceMotion || batterySaver,
  };
}

export function saveSettings(s: PlayerSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    sessionSettings = undefined;
  } catch {
    sessionSettings = s;
  }
  window.dispatchEvent(new Event(KEY));
}

/** Đọc 1 cài đặt ở component không giữ prefs (bản đồ); đổi trong Cài đặt là cập nhật ngay. */
export function useSetting<K extends keyof PlayerSettings>(key: K): PlayerSettings[K] {
  return useSyncExternalStore(
    (fn) => (window.addEventListener(KEY, fn), () => window.removeEventListener(KEY, fn)),
    () => loadSettings()[key],
    () => DEFAULT_SETTINGS[key],
  );
}
