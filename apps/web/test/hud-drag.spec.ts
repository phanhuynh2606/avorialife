// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import { minimapHandle, resetHudPositions } from "../src/components/hud-drag";

it("resets mounted and hidden HUD positions without clearing other settings", () => {
  const widget = document.createElement("div");
  const handle = document.createElement("span");
  widget.append(handle);
  vi.spyOn(window, "matchMedia").mockReturnValue({
    matches: true,
  } as MediaQueryList);
  vi.spyOn(handle, "getClientRects").mockReturnValue([
    new DOMRect(),
  ] as unknown as DOMRectList);
  const keys = ["avoria.hud.minimap", "avoria.hud.chat", "avoria.hud.street"];
  for (const key of keys) localStorage.setItem(key, '{"x":30,"y":20}');
  localStorage.setItem("other", "saved");
  const cleanup = minimapHandle(handle);
  try {
    expect(widget.style.translate).toBe("30px 20px");
    resetHudPositions();
    for (const key of keys) expect(localStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem("other")).toBe("saved");
    expect(widget.style.translate).toBe("");
    handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    expect(widget.style.translate).toBe("10px 0px");
  } finally {
    cleanup?.();
    vi.restoreAllMocks();
    localStorage.clear();
  }
});
