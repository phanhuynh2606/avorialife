import { z } from "zod";
import { FEEDBACK_MAX_IMAGES, imageDataUrl } from "./feedback";

// Phiếu hỗ trợ riêng tư (SUP-01): chỉ chủ phiếu và Admin đọc; việc công khai vẫn đi qua Góp ý
export const SUPPORT_ROUTES = {
  BASE: "v1/support",
  DETAIL: ":id",
} as const;
// Admin: GET support, GET support/:id, PATCH support/:id, POST support/:id/compensate
export const ADMIN_SUPPORT = "support";

export const SUPPORT_CATEGORIES = ["lost_item", "bug", "account", "other"] as const;
export const SUPPORT_STATUSES = ["NEW", "IN_PROGRESS", "DONE"] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];

// Gửi kèm header Idempotency-Key để bấm 2 lần không tạo 2 phiếu
const metric = z.number().finite().nonnegative();
export const SupportDiagnosticsSchema = z.object({
  build: z.string().max(64),
  zone: z.string().max(64),
  x: z.number().finite(),
  y: z.number().finite(),
  poi: z.string().max(80).optional(),
  vehicle: z.string().max(64).optional(),
  quality: z.string().max(32),
  fps: metric,
  frameP95Ms: metric,
  stutterCount: metric.int(),
  gpu: z.string().max(256),
  backend: z.enum(["WebGPU", "WebGL2"]),
  width: metric.int(),
  height: metric.int(),
  dpr: metric,
}).refine((value) => JSON.stringify(value).length <= 1024);
export type SupportDiagnostics = z.infer<typeof SupportDiagnosticsSchema>;

export const SupportCreateSchema = z.object({
  diagnostics: SupportDiagnosticsSchema.optional(),
  category: z.enum(SUPPORT_CATEGORIES),
  title: z.string().trim().min(5).max(120),
  body: z.string().trim().min(10).max(2000),
  images: z.array(imageDataUrl).max(FEEDBACK_MAX_IMAGES).default([]),
}).refine((value) => !value.diagnostics || value.category === "bug");
export type SupportCreate = z.infer<typeof SupportCreateSchema>;

export interface SupportCompensation {
  xu: number;
  items: { code: string; name: string; quantity: number }[];
}

export interface SupportTicketView {
  id: string;
  category: SupportCategory;
  status: SupportStatus;
  title: string;
  body: string;
  imageCount: number;
  adminReply: string | null;
  /** Đã đền bù qua Hộp thư (mỗi phiếu 1 lần); null = chưa. */
  compensation: SupportCompensation | null;
  createdAt: string;
  updatedAt: string;
}
/** Xem chi tiết 1 phiếu: kèm ảnh dạng data URL (ảnh riêng tư nên không có link công khai). */
export interface SupportTicketDetail extends SupportTicketView {
  images: string[];
}
export interface AdminSupportTicket extends SupportTicketView {
  playerId: string;
  playerName: string;
}
export interface AdminSupportTicketDetail extends AdminSupportTicket {
  diagnostics?: SupportDiagnostics;
  images: string[];
}

export const AdminSupportListQuerySchema = z.object({
  status: z.enum(SUPPORT_STATUSES).optional(),
  category: z.enum(SUPPORT_CATEGORIES).optional(),
  cursor: z.string().uuid().optional(),
});
export type AdminSupportListQuery = z.infer<typeof AdminSupportListQuerySchema>;

export interface AdminSupportListResponse {
  items: AdminSupportTicket[];
  nextCursor: string | null;
}

export const SupportAdminUpdateSchema = z.object({
  status: z.enum(SUPPORT_STATUSES),
  adminReply: z.string().trim().max(2000).nullable().optional(),
  reason: z.string().trim().min(3).max(200),
});
export type SupportAdminUpdate = z.infer<typeof SupportAdminUpdateSchema>;

// Trần chặn gõ nhầm/lộ token: đền bù lớn hơn thì dùng Cộng/trừ tài sản (có bước xác nhận 2 lần)
export const SUPPORT_COMP_MAX_XU = 1_000_000;
export const SUPPORT_COMP_MAX_QUANTITY = 999;

// Đền bù gửi qua Hộp thư, mỗi phiếu 1 lần; chỉ vật phẩm có trong item_definitions
export const SupportCompensateSchema = z
  .object({
    xu: z.number().int().min(0).max(SUPPORT_COMP_MAX_XU).default(0),
    items: z
      .array(
        z.object({
          code: z.string().min(1).max(64),
          quantity: z.number().int().positive().max(SUPPORT_COMP_MAX_QUANTITY),
        }),
      )
      .max(10)
      .default([]),
    reason: z.string().trim().min(3).max(200),
    // 2 bước như Cộng/trừ tài sản: lần 1 không gửi token → nhận bản xem trước + token; lần 2 gửi lại đúng nội dung kèm token
    confirmToken: z.string().min(1).optional(),
  })
  .refine((b) => b.xu > 0 || b.items.length > 0, "Chọn số Xu hoặc vật phẩm để đền bù");
export type SupportCompensate = z.infer<typeof SupportCompensateSchema>;

/** Trả về ở bước 1 (chưa gửi gì); token hết hạn sau vài phút và chỉ dùng 1 lần. */
export interface SupportCompensatePreview {
  preview: {
    playerId: string;
    playerName: string;
    xu: number;
    items: { code: string; name: string; quantity: number }[];
    reason: string;
  };
  confirmToken: string;
}
