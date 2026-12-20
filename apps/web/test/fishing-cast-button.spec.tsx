// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FISHING_PHASE, type FishingView } from "@avoria/game-client/bridge";
import { FishingCastButton } from "../src/components/FishingCastButton";

const WINDUP_MS = 1200;
const container = document.createElement("div");
document.body.append(container);
let root: ReturnType<typeof createRoot>;
const cast = vi.fn<(power: number) => Promise<void>>();
const view: FishingView = {
  poi: "test",
  phase: FISHING_PHASE.IDLE,
  power: 0,
  tension: 0,
  progress: 0,
  caught: null,
};

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  view.power = 0;
  cast.mockResolvedValue(undefined);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <FishingCastButton view={view} cast={() => cast(view.power)} />,
    ),
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const button = () => container.querySelector<HTMLButtonElement>("button")!;
/** Chạm giữ: pointerdown → đủ lực → pointerup. Trên cảm ứng trình duyệt có thể gửi lostpointercapture trước pointerup. */
const pointer = (type: string) =>
  act(async () => {
    button().dispatchEvent(
      new PointerEvent(type, {
        pointerId: 1,
        pointerType: "touch",
        button: type === "pointerdown" ? 0 : -1,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
const chargeToFull = () =>
  act(async () => {
    vi.advanceTimersByTime(WINDUP_MS + 400);
  });

it("lostpointercapture rồi pointerup vẫn quăng", async () => {
  await pointer("pointerdown");
  await chargeToFull();
  expect(view.power).toBe(1);
  await pointer("lostpointercapture");
  await pointer("pointerup");
  expect(cast).toHaveBeenCalledExactlyOnceWith(1);
});

it("pointercancel vẫn hủy, pointerup sau đó không quăng", async () => {
  await pointer("pointerdown");
  await chargeToFull();
  await pointer("pointercancel");
  await pointer("pointerup");
  expect(cast).not.toHaveBeenCalled();
  expect(view.power).toBe(0);
  expect(button().textContent).toContain("Quăng câu");
});

it("bàn phím giữ nguyên hành vi: keyup quăng", async () => {
  const key = (type: string) =>
    act(async () => {
      button().dispatchEvent(
        new KeyboardEvent(type, { key: " ", bubbles: true, cancelable: true }),
      );
    });
  await key("keydown");
  await chargeToFull();
  await key("keyup");
  expect(cast).toHaveBeenCalledExactlyOnceWith(1);
});
