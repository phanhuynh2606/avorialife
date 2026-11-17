import {
  CHAT_PROTOCOL_MAX_LENGTH,
  CHAT_RAW_INPUT_MAX_LENGTH,
} from "@avoria/game-config";

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F-\u009F\u200B-\u200D\uFEFF]/g;
const MULTI_SPACE_RE = /\s+/g;
const URL_PROTOCOL_RE = /(?:https?:\/\/|www\.)\S+/i;
const DOMAIN_RE =
  /(?<![\d.\p{L}])[\p{L}0-9-]+(?:\.[\p{L}0-9-]+)*\.(?:com|net|org|vn|io|co|me|gg|ly|xyz|info|biz|tv|app|dev|edu|gov|online|site|shop|club|vip|tk|ml|ga|cf)(?=$|[\s/:?#.,!?)])/iu;

/** Loại bỏ ký tự điều khiển và gom khoảng trắng thừa, giữ nguyên ký tự người dùng (<, >, &). */
export function sanitizeChatText(raw: string): string {
  return raw.replace(CONTROL_CHARS_RE, "").replace(MULTI_SPACE_RE, " ").trim();
}

/** Kiểm tra chuỗi (đã sanitize) có chứa URL hoặc tên miền hay không. */
export function containsLink(text: string): boolean {
  return URL_PROTOCOL_RE.test(text) || DOMAIN_RE.test(text);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Che từ/cụm từ cấm bằng `***` theo ranh giới từ Unicode để không làm hỏng từ tiếng Việt bình thường.
 */
export function maskBannedWords(
  text: string,
  bannedWords: readonly string[],
): string {
  const normalized = [
    ...new Set(
      bannedWords.map((w) => sanitizeChatText(w).toLowerCase()).filter(Boolean),
    ),
  ].sort((a, b) => b.length - a.length);
  if (normalized.length === 0) return text;

  let out = text;
  for (const word of normalized) {
    const pattern = new RegExp(
      `(^|[^\\p{L}\\p{N}])(${escapeRegex(word)})(?=$|[^\\p{L}\\p{N}])`,
      "giu",
    );
    out = out.replace(pattern, "$1***");
  }
  return out;
}

/** Escape HTML khi cần xuất sang ngữ cảnh HTML thô ngoài React/Canvas. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export type PrepareChatResult =
  | { ok: true; message: string }
  | { ok: false; code: "BAD_CHAT" | "LINK_BLOCKED"; error: string };

/**
 * Chuỗi chuẩn hóa, lọc link và che từ cấm theo đúng thứ tự an toàn (R6):
 * kiểm kích thước thô → sanitize/trim → kiểm non-empty & maxLength → chặn link → che từ cấm → kiểm output.
 */
export function prepareChatMessage(
  raw: string,
  bannedWords: readonly string[],
  maxLength = CHAT_PROTOCOL_MAX_LENGTH,
): PrepareChatResult {
  if (typeof raw !== "string" || raw.length > CHAT_RAW_INPUT_MAX_LENGTH) {
    return {
      ok: false,
      code: "BAD_CHAT",
      error: `Tin nhắn tối đa ${maxLength} ký tự`,
    };
  }

  const sanitized = sanitizeChatText(raw);
  if (!sanitized || sanitized.length > maxLength) {
    return {
      ok: false,
      code: "BAD_CHAT",
      error: sanitized
        ? `Tin nhắn tối đa ${maxLength} ký tự`
        : "Tin nhắn không được để trống",
    };
  }

  if (containsLink(sanitized)) {
    return {
      ok: false,
      code: "LINK_BLOCKED",
      error: "Không được gửi đường dẫn trong chat",
    };
  }

  const masked = maskBannedWords(sanitized, bannedWords).trim();
  if (!masked || masked.length > maxLength || containsLink(masked)) {
    return {
      ok: false,
      code: "BAD_CHAT",
      error: `Tin nhắn không hợp lệ hoặc vượt quá ${maxLength} ký tự`,
    };
  }

  return { ok: true, message: masked };
}
