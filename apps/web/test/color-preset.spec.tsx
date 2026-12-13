// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { GameSettings } from "../src/components/settings/GameSettings";
import { DEFAULT_SETTINGS } from "../src/lib/settings";

it("shows the saved preview and only offers filters when grading is active", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const setPref = vi.fn();
  const render = (available: boolean) =>
    act(async () => {
      root.render(
        <GameSettings
          open
          colorGrading={available}
          prefs={{ ...DEFAULT_SETTINGS, colorPreset: "sunny" }}
          setPref={setPref}
          renderer="WebGPU"
          fps={60}
          tutorialFinished
          player={{ username: "qa", displayName: "QA", level: 1 }}
          onClose={vi.fn()}
          onLogout={vi.fn()}
        />,
      );
    });
  try {
    await render(true);
    const group = () => container.querySelector('[aria-label="Bộ lọc ảnh"]');
    expect(group()?.querySelector('[aria-pressed="true"]')?.textContent).toBe(
      "Nắng Hà Nội",
    );
    expect(
      container.querySelector('img[src="/images/color-sunny.webp"]'),
    ).toBeTruthy();
    const film = Array.from(group()!.querySelectorAll("button")).find(
      (b) => b.textContent === "Phim xưa",
    );
    await act(async () => film?.click());
    expect(setPref).toHaveBeenCalledWith({ colorPreset: "film" });
    await render(false);
    expect(group()).toBeNull();
    expect(container.textContent).toContain("Bật hiệu ứng môi trường");
  } finally {
    await act(async () => root.unmount());
  }
});
