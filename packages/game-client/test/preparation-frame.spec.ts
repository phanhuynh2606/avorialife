import { afterEach, expect, it, vi } from "vitest";
import { schedulePreparation } from "../src/preparation-frame";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup(hidden = false) {
  vi.useFakeTimers();
  let paint: FrameRequestCallback = () => {};
  vi.stubGlobal("document", { hidden });
  vi.stubGlobal("requestAnimationFrame", vi.fn((callback: FrameRequestCallback) => {
    paint = callback;
    return 1;
  }));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  return () => paint(16);
}

it("continues preparation once if a visible frame wins the timeout race", () => {
  const paint = setup();
  const next = vi.fn();
  schedulePreparation(next);
  paint();
  vi.advanceTimersByTime(1000);
  expect(next).toHaveBeenCalledTimes(1);
});

it("continues an occluded window without a painted frame", () => {
  const paint = setup();
  const next = vi.fn();
  schedulePreparation(next);
  vi.advanceTimersByTime(100);
  paint();
  expect(next).toHaveBeenCalledTimes(1);
});

it("cancels both the timer and any already queued frame callback", () => {
  const paint = setup();
  const next = vi.fn();
  schedulePreparation(next)();
  paint();
  vi.advanceTimersByTime(1000);
  expect(next).not.toHaveBeenCalled();
});

it("uses a message task while hidden and releases its ports", () => {
  setup(true);
  const close = vi.fn();
  const port1 = { onmessage: () => {}, close };
  const postMessage = vi.fn();
  vi.stubGlobal("MessageChannel", class {
    port1 = port1;
    port2 = { close, postMessage };
  });
  const next = vi.fn();
  schedulePreparation(next);
  expect(postMessage).toHaveBeenCalledTimes(1);
  expect(requestAnimationFrame).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  port1.onmessage();
  port1.onmessage();
  expect(next).toHaveBeenCalledTimes(1);
  expect(close).toHaveBeenCalledTimes(2);
});
