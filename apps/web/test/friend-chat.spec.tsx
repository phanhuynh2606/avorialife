// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { FriendChat } from "../src/components/FriendChat";
import { api } from "../src/lib/api";

vi.mock("../src/lib/api", () => ({ api: vi.fn(), ApiError: class extends Error {} }));

it("nhận thêm tin khi đang mở mà không hỏng màn hình trên trình duyệt có scrollIntoView trả Promise", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  Element.prototype.scrollIntoView = vi.fn(() => Promise.resolve()) as never;
  const row = (id: string, message: string) => ({ id, senderId: "ban", message, createdAt: "2026-12-23T03:00:00.000Z" });
  vi.mocked(api).mockResolvedValueOnce([row("1", "Chào bạn")]).mockResolvedValue([row("1", "Chào bạn"), row("2", "Qua chơi nhé")]);
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(<FriendChat friend={{ id: "ban", displayName: "Tí" } as never} onBack={vi.fn()} />));
  expect(host.textContent).toContain("Chào bạn");
  await act(async () => vi.advanceTimersByTimeAsync(4000));
  expect(host.textContent).toContain("Qua chơi nhé");
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
