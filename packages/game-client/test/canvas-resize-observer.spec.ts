import { afterEach, expect, it, vi } from "vitest";
import { CanvasResizeObserver } from "../src/canvas-resize-observer";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup() {
  vi.useFakeTimers();
  vi.stubGlobal("document", { hidden: false });
  vi.stubGlobal("requestAnimationFrame", vi.fn(() => 1));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  let notify: ResizeObserverCallback = () => {};
  const disconnect = vi.fn();
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: ResizeObserverCallback) { notify = callback; }
    observe() {}
    unobserve() {}
    disconnect = disconnect;
  });
  const callback = vi.fn();
  const observer = new CanvasResizeObserver(callback);
  const target = {} as Element;
  observer.observe(target);
  return { callback, observer, target, disconnect, notify: () => notify([{ target } as ResizeObserverEntry], observer) };
}

it("requests initial R3F measurement even when native ResizeObserver and rAF are silent", () => {
  const { callback, observer } = setup();
  vi.advanceTimersByTime(100);
  expect(callback).toHaveBeenCalledExactlyOnceWith([], observer);
  observer.disconnect();
});

it("uses the native notification and cancels the pending fallback", () => {
  const { callback, observer, notify } = setup();
  notify();
  vi.advanceTimersByTime(100);
  expect(callback).toHaveBeenCalledTimes(1);
  observer.disconnect();
});

it("releases pending measurement work on disconnect", () => {
  const { callback, observer, disconnect } = setup();
  observer.disconnect();
  vi.advanceTimersByTime(100);
  expect(callback).not.toHaveBeenCalled();
  expect(disconnect).toHaveBeenCalledTimes(1);
});
