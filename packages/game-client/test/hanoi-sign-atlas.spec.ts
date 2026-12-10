import { afterEach, expect, it, vi } from "vitest";
import { createSignAtlas } from "../src/hanoi/HanoiSigns";

afterEach(() => vi.unstubAllGlobals());

it("yields between labels and publishes the complete atlas only after the last label", () => {
  const context = {
    scale: vi.fn(), fillRect: vi.fn(), strokeRect: vi.fn(),
    measureText: () => ({ width: 10 }), fillText: vi.fn((text: string) => text),
  };
  const canvas = { width: 0, height: 0, getContext: () => context };
  vi.stubGlobal("document", { createElement: () => canvas });
  vi.stubGlobal("window", { devicePixelRatio: 1 });
  const drawing = createSignAtlas(["Phố Hà Nội", "§Công viên"]);
  expect(drawing.next().done).toBe(false);
  expect(context.fillText).not.toHaveBeenCalled();
  expect(drawing.next().done).toBe(false);
  expect(context.fillText).toHaveBeenCalledTimes(1);
  const completed = drawing.next();
  expect(completed.done).toBe(true);
  expect(context.fillText.mock.calls.map(args => args[0])).toEqual(["Phố Hà Nội", "Công viên"]);
  if (!completed.done) throw new Error("Atlas chưa hoàn tất");
  expect(completed.value.rows).toBe(1);
  expect(completed.value.tex.image).toBe(canvas);
  completed.value.tex.dispose();
});
