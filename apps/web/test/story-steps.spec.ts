import { SIDE_QUESTS, DEFAULT_GAMEPLAY_CONFIG, idleTip } from "@avoria/game-config";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import {
  StoryPin,
  storyStepList,
  storySteps,
} from "../src/components/StoryDialog";

it("thẻ cốt truyện chỉ gợi ý bếp khi cấp mở đã publish cho phép", () => {
  const story: ComponentProps<typeof StoryPin>["story"] = {
    code: "first_story",
    status: "LOCKED",
    name: "Về quê",
    npc: "ba_tu",
    level: 3,
    objectives: [],
    deliver: [],
    rewardXu: 0,
    rewardXp: 0,
    title: null,
    tree: null,
    dialog: null,
  };
  const render = (unlockLevel: number) =>
    renderToStaticMarkup(
      createElement(StoryPin, {
        story,
        level: 2,
        onOpen: () => undefined,
        tipConfig: {
          ...DEFAULT_GAMEPLAY_CONFIG,
          cooking: { ...DEFAULT_GAMEPLAY_CONFIG.cooking, unlockLevel },
          orders: { ...DEFAULT_GAMEPLAY_CONFIG.orders, unlockLevel: 6 },
          shipper: { ...DEFAULT_GAMEPLAY_CONFIG.shipper, unlockLevel: 6 },
        },
      }),
    );
  expect(render(2)).toContain("Nấu món ở bếp củi");
  expect(render(6)).not.toContain("Nấu món ở bếp củi");
  expect(render(6)).toContain("Mở ở Cấp 3");
});

it("gợi ý Bảng đơn và Shipper theo từng mốc đã publish", () => {
  const { cooking, orders, shipper } = DEFAULT_GAMEPLAY_CONFIG;
  const config = {
    cooking: { ...cooking, unlockLevel: 10 },
    orders: { ...orders, unlockLevel: 1 },
    shipper: { ...shipper, unlockLevel: 2 },
  };
  expect(idleTip(1, config, 60_000)).toContain("Bảng đơn hàng");
  expect(idleTip(2, config, 60_000)).toContain("Shipper");
});

it("cốt truyện: mỗi mục tiêu một dòng, mục giao đồ ghi tên món", () => {
  const story = {
    objectives: [
      { label: "Thu hoạch", progress: 3, target: 3 },
      { label: "Giao đơn", progress: 0, target: 1 },
    ],
    deliver: [{ itemCode: "dish_banh_mi_nuong", quantity: 1 }],
  } as unknown as Parameters<typeof storyStepList>[0];
  expect(storyStepList(story)).toEqual([
    { text: "Thu hoạch 3/3", done: true },
    { text: "Giao đơn 0/1", done: false },
    { text: "Mang 1 Bánh Mì Nướng", done: false },
  ]);
  expect(storySteps(story, true)).toBe("Giao đơn 0/1 · Mang 1 Bánh Mì Nướng");
});

it("ghi rõ hành động và đối tượng cho mọi bước truyện và chuyện riêng", () => {
  const quests = [...DEFAULT_GAMEPLAY_CONFIG.quest.story, ...SIDE_QUESTS];
  const steps = quests.flatMap((q) => storyStepList({
    ...q,
    objectives: q.objectives.map((o) => ({ ...o, progress: 0 })),
    deliver: q.deliver ?? [],
  } as Parameters<typeof storyStepList>[0])).map((step) => step.text);
  expect(steps.join(" ")).not.toMatch(/Mục tiêu|crop_|dish_/);
  expect(steps).toContain("Nói chuyện với Bác sĩ Tâm 0/3");
  expect(steps).toContain("Câu Cá Tra Khổng Lồ 0/1");
  expect(steps).toContain("Câu cá ở Khu Câu Cá Bến Sen 0/1");
  expect(steps).toContain("Nhận nuôi chó ở Phòng khám Thú y 0/1");
  expect(steps).toContain("Làm 1 ca Dọn rác ở Công Viên Bến Sen (0/1)");
});
