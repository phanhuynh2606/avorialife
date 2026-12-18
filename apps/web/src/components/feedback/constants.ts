import type { FeedbackView } from "@avoria/contracts";
import { FEEDBACK_ROUTES } from "@avoria/contracts";
import { API_URL } from "../../lib/api";

export const FEEDBACK_CATEGORY_LABELS: Record<
  FeedbackView["category"],
  string
> = {
  bug: "Lỗi",
  idea: "Ý tưởng",
  other: "Khác",
};

export const FEEDBACK_STATUS_LABELS: Record<FeedbackView["status"], string> = {
  NEW: "Mới",
  PLANNED: "Đã lên kế hoạch",
  IN_PROGRESS: "Đang làm",
  DONE: "Đã xong",
  REJECTED: "Không làm",
};

export const FEEDBACK_LOGIN = "/login?next=/gop-y";

export function feedbackImage(id: string, index: number) {
  return `${API_URL}/${FEEDBACK_ROUTES.BASE}/${FEEDBACK_ROUTES.IMAGE.replace(":id", encodeURIComponent(id)).replace(":index", String(index))}`;
}

export function matchesTitle(title: string, query: string) {
  const normalize = (value: string) =>
    value
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replaceAll("đ", "d")
      .trim()
      .replace(/\s+/g, " ");
  const candidate = normalize(title);
  return normalize(query)
    .split(" ")
    .every((word) => candidate.includes(word));
}
