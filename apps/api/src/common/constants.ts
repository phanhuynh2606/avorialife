// Hằng số hạ tầng của API (không phải số gameplay — số gameplay nằm ở @avoria/game-config)
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 3600;
// Giữ kết quả theo Idempotency-Key đủ lâu cho client retry sau timeout mạng
export const IDEMPOTENCY_TTL_SECONDS = 60;
