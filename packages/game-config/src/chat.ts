// Cấu hình chat khu vực, emote và danh sách từ cấm khởi tạo (ADR-042, PD-17, PD-42).

export const CHAT_PROTOCOL_MAX_LENGTH = 200 as const;
// Chặn input quá khổ trước khi sanitize (R6)
export const CHAT_RAW_INPUT_MAX_LENGTH = 512 as const;

export const EMOTES = [
  { code: "heart", label: "Thả tim", icon: "❤️" },
  { code: "wave", label: "Vẫy tay", icon: "👋" },
  { code: "hug", label: "Ôm", icon: "🤗" },
  { code: "blow_kiss", label: "Hôn gió", icon: "😘" },
  { code: "cheer", label: "Cổ vũ", icon: "🎉" },
  { code: "sit", label: "Ngồi", icon: "🪑" },
  { code: "laugh", label: "Cười", icon: "😄" },
  { code: "sad", label: "Buồn", icon: "😢" },
  { code: "triumph", label: "Đắc thắng", icon: "🏆" },
] as const;

/** Biểu cảm cần mở khóa (đổi bằng Phiếu Giải Trí ở Quầy Đổi Quà). */
export const UNLOCKABLE_EMOTES = ["triumph"] as const;
export type UnlockableEmoteCode = (typeof UNLOCKABLE_EMOTES)[number];

export type EmoteDef = (typeof EMOTES)[number];
export type EmoteCode = EmoteDef["code"];

export const CHAT_CONFIG = {
  maxLength: CHAT_PROTOCOL_MAX_LENGTH,
  minIntervalMs: 2_000,
  windowMs: 30_000,
  maxPerWindow: 10,
  emoteCooldownMs: 1_500,
  autoMuteReportThreshold: 3,
  autoMuteWindowMinutes: 10,
  autoMuteDurationMinutes: 10,
  logRetentionDays: 30,
  reportRetentionDays: 180,
} as const;

// Danh sách khởi tạo để seed lần đầu vào bảng chat_banned_words (Admin chỉnh sau đó, không tự hồi sinh khi xóa hết).
export const DEFAULT_BANNED_WORDS = [
  "địt",
  "đụ",
  "lồn",
  "cặc",
  "buồi",
  "đĩ",
  "ngu lồn",
  "óc chó",
  "chó đẻ",
  "mẹ kiếp",
  "khốn nạn",
  "scam",
  "hack xu",
  "bán acc",
] as const;
