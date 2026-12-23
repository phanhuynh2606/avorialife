// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { NewsPopup } from "../src/components/settings/NewsPopup";
import { LATEST_NEWS, WHATS_NEW } from "../src/lib/whats-new";

const job = vi.hoisted(() => ({ active: false, done: false }));
vi.mock("../src/lib/job-state", () => ({
  useJobState: () => ({
    session: job.active ? {} : undefined,
    finished: job.done ? { reason: "done" } : undefined,
  }),
}));

it("hoãn tin khi làm và kết ca, chỉ hiện một lần khi rảnh", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(
    document.body.appendChild(document.createElement("div")),
  );
  const setPref = vi.fn();
  const render = (seenNews: string) =>
    act(async () =>
      root.render(<NewsPopup seenNews={seenNews} setPref={setPref} />),
    );
  try {
    job.active = true;
    await render("");
    expect(document.querySelector(".gpn")).toBeNull();
    job.active = false;
    job.done = true;
    await render("");
    expect(document.querySelector(".gpn")).toBeNull();
    expect(setPref).not.toHaveBeenCalled();
    job.done = false;
    await render("");
    expect(document.body.textContent).toContain(WHATS_NEW[0]!.items[0]);
    await act(async () =>
      document.querySelector<HTMLButtonElement>(".gpn-foot button")!.click(),
    );
    expect(setPref).toHaveBeenCalledExactlyOnceWith({ seenNews: LATEST_NEWS });
    await render(LATEST_NEWS);
    expect(document.querySelector(".gpn")).toBeNull();
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
