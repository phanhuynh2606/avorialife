// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { FeedbackBoard } from "../src/components/feedback/FeedbackBoard";

vi.mock("next/navigation", () => {
  const router = {};
  return { useRouter: () => router };
});
vi.mock("../src/lib/api", () => ({
  API_URL: "",
  hasSession: () => true,
  api: async () => ({
    items: ["Đã cập nhật", null].map((adminReply, id) => ({
      id,
      adminReply,
      title: "Đổi màu xe",
      category: "idea",
      status: "NEW",
      createdAt: "2026-12-19",
      imageCount: 0,
      votes: 3,
    })),
  }),
}));

it("chỉ gắn huy hiệu cho góp ý có phản hồi", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    await act(async () => root.render(<FeedbackBoard />));
    const cards = host.querySelectorAll("article");
    expect(cards).toHaveLength(2);
    expect(cards[0]?.textContent).toContain("Đội phát triển đã trả lời");
    expect(cards[1]?.textContent).not.toContain("Đội phát triển đã trả lời");
    expect(
      cards[0]?.querySelector("button")?.getAttribute("aria-label"),
    ).toContain("3 lượt bình chọn");
    await act(async () =>
      host.querySelector<HTMLButtonElement>("button")!.click(),
    );
    expect(host.querySelector("form")?.textContent).toContain("Chưa chọn ảnh");
    expect(
      host.querySelector('input[type="file"]')?.closest("label")?.textContent,
    ).toContain("Chọn ảnh");
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
