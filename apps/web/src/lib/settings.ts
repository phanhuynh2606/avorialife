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
}

const KEY = "avoria.settings";
export const DEFAULT_SETTINGS: PlayerSettings = { quality: "Trung", limitFps: 0, camSpeed: 1, invertY: false, seenNews: "" };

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

/** Nhật ký cập nhật hiện trong Cài đặt → Có gì mới; thêm bản mới lên ĐẦU danh sách. */
export const WHATS_NEW: { version: string; date: string; items: string[] }[] = [
  {
    version: "2026.11.22",
    date: "22/11/2026",
    items: [
      "Bản đồ: bấm ghim mở thẻ có nút Chỉ đường; danh sách địa điểm bên phải, ghim gom nhóm khi thu nhỏ",
      "Bản đồ: dấu ❗ có việc, ★ cốt truyện, ✔ xong việc chờ nhận thưởng trên từng địa điểm",
      "Hướng dẫn đầu game: bước 2 đổi thành gieo kín 3 ô (lúa mì chín nhanh, không cần tưới)",
      "Thẻ mở khóa chuồng gà/bò/heo chỉ rõ: bấm vào chuồng trong vườn để mua con giống",
      "Cài đặt: độ nhạy camera, đảo trục dọc, bảng phím tắt, mục Có gì mới",
    ],
  },
  {
    version: "2026.11.21",
    date: "21/11/2026",
    items: [
      "Chương 2 \"Sổ tay ông Hai\": 4 NPC mỗi người 3 bước, gom đủ 4 trang sổ",
      "Đặt đồ trang trí tự do trong vườn theo lưới 1 m",
      "Độ thân NPC và nhiệm vụ riêng của từng NPC",
      "Câu cá ở Khu Câu Cá (Lv 17)",
      "Phố mới: Tiệm Xe Đạp, Khu Câu Cá, Bến Tàu, Khu Trò Chơi, Phòng khám Thú Y",
    ],
  },
];
export const LATEST_NEWS = WHATS_NEW[0]!.version;
