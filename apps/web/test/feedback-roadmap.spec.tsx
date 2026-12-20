// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { FEEDBACK_ROUTES, type FeedbackListResponse, type FeedbackView } from "@avoria/contracts";
import { expect, it, vi } from "vitest";
import { FeedbackRoadmap, ROADMAP_STATUSES, groupRoadmap } from "../src/components/feedback/FeedbackRoadmap";

const item = (id: string, status: FeedbackView["status"], title: string, extra: Partial<FeedbackView> = {}): FeedbackView => ({
  id, status, title, category: "idea", body: "", author: "Bé Mạ", imageCount: 0,
  votes: 3, votedByMe: false, mine: false, adminReply: null, rewardXu: 0, createdAt: "2026-12-21", ...extra,
});

it("gom góp ý theo trạng thái Admin đã duyệt, bỏ Mới và Không làm", () => {
  expect(ROADMAP_STATUSES).toEqual(["PLANNED", "IN_PROGRESS", "DONE"]);
  const groups = groupRoadmap([item("1", "DONE", "A"), item("2", "NEW", "B"), item("3", "IN_PROGRESS", "C"), item("4", "REJECTED", "D")]);
  expect(groups.map(({ status, items }) => [status, items.map(({ title }) => title)])).toEqual([
    ["PLANNED", []],
    ["IN_PROGRESS", ["C"]],
    ["DONE", ["A"]],
  ]);
});

const api = vi.hoisted(() => vi.fn<(url: string) => Promise<FeedbackListResponse>>());
vi.mock("../src/lib/api", () => ({ api }));

it("Lộ trình hiện góp ý theo từng trạng thái, mỗi trạng thái một yêu cầu", async () => {
  api.mockImplementation(async (url: string) => ({
    items: url.includes("IN_PROGRESS") ? [item("3", "IN_PROGRESS", "Thêm ghế đá")] : url.includes("DONE") ? [item("1", "DONE", "Đổi màu xe")] : [],
    nextCursor: null,
  }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    await act(async () => root.render(<FeedbackRoadmap />));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(api.mock.calls.map(([url]) => url).sort()).toEqual(
      ["DONE", "IN_PROGRESS", "PLANNED"].map((status) => `${FEEDBACK_ROUTES.BASE}?status=${status}&sort=new`).sort(),
    );
    expect(host.textContent).not.toContain("Đã lên kế hoạch");
    expect(host.textContent).toMatch(/Đang làm 1 góp ý.*Thêm ghế đá.*Ý tưởng · 3 lượt bình chọn.*Đã xong 1 góp ý.*Đổi màu xe/);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
