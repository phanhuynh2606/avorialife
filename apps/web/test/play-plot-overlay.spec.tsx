// @vitest-environment happy-dom
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { PlayPlotOverlay } from "../src/components/play/PlayPlotOverlay";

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
