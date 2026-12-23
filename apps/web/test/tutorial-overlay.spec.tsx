import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { TutorialOverlay } from "../src/components/TutorialOverlay";

it("chỉ chúc lên cấp khi bắt đầu bước ăn, không lặp lại khi nhận thưởng", () => {
  const render = (claimable: boolean) =>
    renderToStaticMarkup(
      createElement(TutorialOverlay, {
        quest: {
          code: "tut_eat_city",
          name: "Ăn 1 món trong túi đồ",
          progress: claimable ? 1 : 0,
          target: 1,
          rewardXu: 50,
          claimed: false,
          claimable,
        },
        intro: false,
        level: 2,
        harvestReady: false,
        onClose: vi.fn(),
        onIntroDone: vi.fn(),
        onChanged: vi.fn(),
      }),
    );
  expect(render(false)).toContain("Lên cấp 2");
  expect(render(true)).not.toContain("Lên cấp 2");
});
