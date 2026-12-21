const actions: Record<string, string> = {
  "auth.login": "Đăng nhập",
  "players.adjust": "Điều chỉnh ví",
  "players.reset_password": "Đặt lại mật khẩu",
  "players.ban": "Khóa tài khoản",
  "players.unban": "Mở khóa tài khoản",
  "players.mute": "Cấm trò chuyện",
  "players.unmute": "Cho phép trò chuyện lại",
  "players.warn": "Cảnh cáo người chơi",
  "reports.dismiss": "Bác báo cáo",
  "reports.ban": "Khóa tài khoản bị báo cáo",
  "reports.mute": "Cấm trò chuyện theo báo cáo",
  "reports.warn": "Cảnh cáo theo báo cáo",
  "config.publish": "Phát hành cấu hình",
  "giftcodes.create": "Tạo mã quà tặng",
  "giftcodes.enable": "Bật mã quà tặng",
  "giftcodes.disable": "Tắt mã quà tặng",
  "chat.banned_words.add": "Thêm từ cấm",
  "chat.banned_words.delete": "Gỡ từ cấm",
  "ops.maintenance.create": "Tạo lịch bảo trì",
  "ops.maintenance.edit": "Sửa lịch bảo trì",
  "ops.maintenance.cancel": "Hủy lịch bảo trì",
  "ops.announcement.create": "Tạo thông báo",
  "ops.announcement.edit": "Sửa thông báo",
  "ops.broadcast.create": "Gửi thư hàng loạt",
  "ops.queue_retry": "Chạy lại tác vụ",
  "ops.event.create": "Tạo nháp sự kiện",
  "ops.event.edit": "Sửa lịch sự kiện",
  "ops.event.schedule": "Lên lịch sự kiện",
  "ops.event.toggle": "Bật hoặc tắt thành phần sự kiện",
  "support.update": "Cập nhật phiếu hỗ trợ",
  "support.compensate": "Bồi hoàn cho người chơi",
  "feedback.update": "Cập nhật góp ý",
  ADMIN_ADJUST: "Điều chỉnh ví",
  CONFIG_PUBLISH: "Phát hành cấu hình",
  PLAYER_MUTE: "Cấm trò chuyện",
  PLAYER_BAN: "Khóa tài khoản",
  SESSION_LOGIN: "Đăng nhập",
};

export function auditLabel(action: string) {
  return Object.hasOwn(actions, action) ? actions[action]! : "Thao tác khác";
}

export const auditFilters = {
  CONFIG: "Cấu hình",
  ADMIN_ADJUST: "Điều chỉnh ví",
  PLAYER: "Kỷ luật người chơi",
  SESSION: "Phiên quản trị",
} as const;

export function auditGroup(action: string) {
  if (action === "players.adjust" || action === "ADMIN_ADJUST")
    return "ADMIN_ADJUST";
  if (action.startsWith("config.") || action.startsWith("CONFIG_"))
    return "CONFIG";
  if (action.startsWith("auth.") || action.startsWith("SESSION_"))
    return "SESSION";
  if (
    action.startsWith("PLAYER_") ||
    /^(players|reports)\.(mute|unmute|ban|unban|warn)$/.test(action)
  )
    return "PLAYER";
  return null;
}

const targets: Record<string, string> = {
  player: "Người chơi",
  event_schedule: "Đợt sự kiện",
  chat_banned_word: "Từ cấm",
  config: "Cấu hình",
  giftcode: "Mã quà tặng",
  WorkerJob: "Tác vụ nền",
  announcement: "Thông báo",
  maintenance_window: "Lịch bảo trì",
  mail_broadcast: "Thư hàng loạt",
  feedback: "Góp ý",
  support_ticket: "Phiếu hỗ trợ",
};

export function auditTarget(raw: string) {
  const type = raw.split(" ")[0] ?? "";
  return Object.hasOwn(targets, type) ? targets[type] : "—";
}
