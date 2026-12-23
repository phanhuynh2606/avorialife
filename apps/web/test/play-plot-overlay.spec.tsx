// @vitest-environment happy-dom
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { PlayPlotOverlay } from "../src/components/play/PlayPlotOverlay";
import { ExpandPlotSheet } from "../src/components/play/ExpandPlotSheet";

it("shows the required level before offering to buy the seventh plot", () => {
  const render = (level: number) => renderToStaticMarkup(
    createElement(ExpandPlotSheet, { level, plotIndex: 6, onClose: vi.fn(), onDone: vi.fn() }),
  );
  expect(render(2)).toContain("Đạt cấp 3 để khai hoang ô thứ 7");
  expect(render(2)).not.toContain("Xác nhận khai hoang");
  expect(render(3)).toContain("Xác nhận khai hoang");
});

it("renders the empty plot and the seed shop shortcut on the first render", () => {
  const html = renderToStaticMarkup(
    createElement(PlayPlotOverlay, {
      at: [160, 140],
      items: [],
      gold: "0",
      offset: 0,
      onClose: vi.fn(),
      onChanged: vi.fn(),
      onPatch: vi.fn(),
      onError: vi.fn(),
      plot: {
        plotIndex: 0,
        status: "EMPTY",
        cropKey: null,
        plantedAt: null,
        harvestDueAt: null,
        hasWater: false,
        hasWeed: false,
        hasBug: false,
        fertilized: false,
      },
    }),
  );
  expect(html).toContain("Mua thêm hạt giống");
});
