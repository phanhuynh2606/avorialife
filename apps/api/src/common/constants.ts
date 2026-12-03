// Hằng số hạ tầng của API (không phải số gameplay — số gameplay nằm ở @avoria/game-config)
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 3600;
// Giữ kết quả theo Idempotency-Key đủ lâu cho client retry sau timeout mạng
export const IDEMPOTENCY_TTL_SECONDS = 60;
// Chống dò giftcode: tối đa N lần nhập sai mỗi người chơi trong cửa sổ
export const GIFTCODE_MAX_FAILS = 10;
export const GIFTCODE_FAIL_WINDOW_SECONDS = 3600;
// Phiên Admin ngắn hơn người chơi; khóa đăng nhập sau nhiều lần sai
export const ADMIN_TOKEN_TTL_SECONDS = 2 * 3600;
export const ADMIN_LOGIN_MAX_FAILS = 5;
export const ADMIN_LOGIN_FAIL_WINDOW_SECONDS = 15 * 60;
// Ngưỡng cao theo riêng email (cửa sổ 1 giờ): đổi IP liên tục cũng không đoán mật khẩu vô hạn
export const ADMIN_LOGIN_EMAIL_MAX_FAILS = 50;
// Người chơi: khóa theo email + IP (15 phút) và riêng email (1 giờ) để chặn dò mật khẩu
export const PLAYER_LOGIN_MAX_FAILS = 10;
export const PLAYER_LOGIN_FAIL_WINDOW_SECONDS = 15 * 60;
export const PLAYER_LOGIN_EMAIL_MAX_FAILS = 50;
