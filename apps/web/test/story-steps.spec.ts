import { expect, it } from "vitest";
import { storyStepList, storySteps } from "../src/components/StoryDialog";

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
