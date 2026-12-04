import type { SupportCategory, SupportStatus } from "@avoria/contracts";

export const SUPPORT_CATEGORY_LABELS: Record<SupportCategory, string> = {
  lost_item: "Mất đồ/tiền",
  bug: "Lỗi",
  account: "Tài khoản",
  other: "Khác",
};

export const SUPPORT_STATUS_LABELS: Record<SupportStatus, string> = {
  NEW: "Mới",
  IN_PROGRESS: "Đang xử lý",
  DONE: "Đã xong",
};
