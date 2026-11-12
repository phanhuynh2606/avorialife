// Hằng số toàn cục và ánh xạ trạng thái cho Avoria Admin

export const ADMIN_ENVIRONMENTS = ["Production", "Staging"] as const;
export type AdminEnvironment = (typeof ADMIN_ENVIRONMENTS)[number];

export const STATUS_COLORS = {
  active: { bg: "#E5F1EA", fg: "#14502F", label: "Hoạt động" },
  muted: { bg: "#FEF3C7", fg: "#B45309", label: "Đang cấm chat" },
  banned: { bg: "#FDECEA", fg: "#B42318", label: "Đang bị khóa" },
  new: { bg: "#FDECEA", fg: "#B42318", label: "Mới gửi" },
  investigating: { bg: "#FDF1E2", fg: "#8A4200", label: "Đang xử lý" },
  resolved: { bg: "#E5F1EA", fg: "#14502F", label: "Đã giải quyết" },
} as const;

export const INVENTORY_MAX_SLOTS = 35;
export const INVENTORY_MAX_STACK = 99;

export const DEFAULT_TICK_RATE_HZ = 10;
export const MAX_ZONE_CHANNEL_CAPACITY = 200;
export const CHANNEL_OVERFLOW_THRESHOLD = 190;
export const AUTHORITATIVE_MOVE_SPEED_MS = 1.5;
export const CHAT_RATE_LIMIT = "5 tin / 10 giây";
