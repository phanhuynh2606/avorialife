import { describe, expect, it } from "vitest";
import { DECOR_CONFIG, decorPlaceError, decorRect } from "../src/decor";

it("mỗi món trang trí thuộc đúng một bộ, giữ 420 điểm cũ và thêm 200 điểm", () => {
  const { items, sets, pointsPerItem, pointsPerSet } = DECOR_CONFIG;
  const codes = sets.flatMap(set => set.codes);
  expect(codes.sort()).toEqual(Object.keys(items).sort());
  expect(codes.length * pointsPerItem + sets.length * pointsPerSet).toBe(620);
  const oldSets = sets.slice(0, 7);
  expect(oldSets.flatMap(set => set.codes).length * pointsPerItem + oldSets.length * pointsPerSet).toBe(420);
});

describe("decor placement", () => {
  const bike = DECOR_CONFIG.items.decor_xe_phuong_hoang!;
  it("xoay đổi chiều chiếm ô", () => {
    expect(decorRect(bike, 2, -5, 0)).toEqual([2, -5, 4, -4]);
    expect(decorRect(bike, 2, -5, 1)).toEqual([2, -5, 3, -3]);
  });
  it("trong vùng, không chồng thì đặt được", () => {
    expect(decorPlaceError(decorRect(bike, 2, -5, 0), [])).toBeNull();
  });
  it("ngoài vùng (giữa lối đi) bị từ chối", () => {
    expect(decorPlaceError(decorRect(bike, 0, 0, 0), [])).not.toBeNull();
  });
  it("tràn mép vùng bị từ chối", () => {
    expect(decorPlaceError(decorRect(bike, 5, -5, 0), [])).not.toBeNull();
  });
  it("chồng lên món khác bị từ chối", () => {
    expect(decorPlaceError(decorRect(bike, 2, -5, 0), [[3, -5, 4, -4]])).not.toBeNull();
  });
  it("mọi món trang trí nhiệm vụ riêng đều có cấu hình đặt", async () => {
    const { SIDE_QUESTS } = await import("../src/side-quests");
    for (const q of SIDE_QUESTS)
      for (const it of q.reward.items ?? []) if (it.code.startsWith("decor_")) expect(DECOR_CONFIG.items[it.code]).toBeDefined();
  });
});
