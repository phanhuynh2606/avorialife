import { afterEach, describe, expect, it, vi } from "vitest";
import {
  prefetchOtherLoadingBackground,
  prepareLoadingBackground,
} from "../src/lib/loading-background";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("ảnh nền màn chờ", () => {
  it("giới hạn thời gian chờ ở 400 ms khi ảnh chưa giải mã", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "Image",
      class {
        decode() {
          return new Promise<void>(() => {});
        }
      },
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const finished = vi.fn();
    const pending = prepareLoadingBackground("/slow.webp").then(finished);
    await vi.advanceTimersByTimeAsync(399);
    expect(finished).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(finished).toHaveBeenCalledOnce();
  });

  it("không tải trước ảnh khu khác khi bật tiết kiệm dữ liệu", () => {
    const idle = vi.fn();
    vi.stubGlobal("requestIdleCallback", idle);
    vi.stubGlobal("navigator", { connection: { saveData: true } });
    prefetchOtherLoadingBackground("farm");
    expect(idle).not.toHaveBeenCalled();
  });
});
