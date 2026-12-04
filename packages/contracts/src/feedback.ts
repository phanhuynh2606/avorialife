import { z } from "zod";

// Góp ý & báo lỗi của người chơi (trang /gop-y), Admin duyệt và thưởng Xu qua Hộp thư
export const FEEDBACK_ROUTES = {
  BASE: "v1/feedback",
  VOTE: ":id/vote",
  IMAGE: ":id/images/:index",
} as const;
export const ADMIN_FEEDBACK = "feedback";

export const FEEDBACK_CATEGORIES = ["bug", "idea", "other"] as const;
export const FEEDBACK_STATUSES = ["NEW", "PLANNED", "IN_PROGRESS", "DONE", "REJECTED"] as const;
export const FEEDBACK_MAX_IMAGES = 3;
// Ảnh đã được trình duyệt thu nhỏ (≤1280px, WebP/JPEG) trước khi gửi
export const FEEDBACK_MAX_IMAGE_BYTES = 400_000;

// Dùng chung cho phiếu hỗ trợ (support.ts)
export const imageDataUrl = z
  .string()
  .regex(/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/)
  .refine((s) => (s.length - s.indexOf(",") - 1) * 0.75 <= FEEDBACK_MAX_IMAGE_BYTES, "Ảnh quá lớn");

export const FeedbackCreateSchema = z.object({
  category: z.enum(FEEDBACK_CATEGORIES),
  title: z.string().trim().min(5).max(120),
  body: z.string().trim().min(10).max(2000),
  images: z.array(imageDataUrl).max(FEEDBACK_MAX_IMAGES).default([]),
});
export type FeedbackCreate = z.infer<typeof FeedbackCreateSchema>;

export const FeedbackListQuerySchema = z.object({
  sort: z.enum(["top", "new"]).default("top"),
  status: z.enum(FEEDBACK_STATUSES).optional(),
  category: z.enum(FEEDBACK_CATEGORIES).optional(),
  mine: z.coerce.boolean().optional(),
  cursor: z.string().uuid().optional(),
});
export type FeedbackListQuery = z.infer<typeof FeedbackListQuerySchema>;

export interface FeedbackView {
  id: string;
  category: (typeof FEEDBACK_CATEGORIES)[number];
  status: (typeof FEEDBACK_STATUSES)[number];
  title: string;
  body: string;
  author: string;
  imageCount: number;
  votes: number;
  votedByMe: boolean;
  mine: boolean;
  adminReply: string | null;
  rewardXu: number;
  createdAt: string;
}
export interface FeedbackListResponse {
  items: FeedbackView[];
  nextCursor: string | null;
}

export const FeedbackAdminUpdateSchema = z.object({
  status: z.enum(FEEDBACK_STATUSES),
  adminReply: z.string().trim().max(1000).nullable().optional(),
  // Thưởng Xu gửi qua Hộp thư 1 lần cho mỗi góp ý; 0 = không thưởng
  rewardXu: z.number().int().min(0).max(5000).default(0),
  reason: z.string().trim().min(3).max(200),
});
export type FeedbackAdminUpdate = z.infer<typeof FeedbackAdminUpdateSchema>;
